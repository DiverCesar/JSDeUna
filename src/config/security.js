import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

// Valores por defecto seguros para desarrollo local.
const DEFAULT_ALLOWED_ORIGIN = 'http://localhost:3000';
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // Ventana: 15 minutos.
const DEFAULT_RATE_LIMIT_MAX = 30; // Máximo de solicitudes por ventana.

// Convierte ALLOWED_ORIGINS (string CSV) en una lista limpia de orígenes permitidos.
export function parseAllowedOrigins(rawOrigins) {
  const source = rawOrigins === undefined ? DEFAULT_ALLOWED_ORIGIN : rawOrigins;
  return String(source)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

// Devuelve true si el rate limit está activo; solo se desactiva con ENABLE_RATE_LIMIT="false".
export function isRateLimitEnabled(env = process.env) {
  if (env.ENABLE_RATE_LIMIT === undefined) return true;
  return String(env.ENABLE_RATE_LIMIT).trim().toLowerCase() !== 'false';
}

// Configura Helmet con cabeceras de endurecimiento (CSP estricta, anti-clickjacking, no-sniff, etc.).
export function createHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          'https://cdn.tailwindcss.com',
          'https://unpkg.com/vue@3.5.22/dist/vue.global.js'
        ],
        styleSrc: ["'self'", 'https://cdn.tailwindcss.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"] // Bloquea embebido en iframes (clickjacking).
      }
    },
    xContentTypeOptions: true, // Evita MIME sniffing.
    xFrameOptions: { action: 'deny' }, // Defensa adicional anti-clickjacking.
    referrerPolicy: { policy: 'no-referrer' } // No filtra la URL en Referer.
  });
}

// Crea CORS que solo permite orígenes explícitos de ALLOWED_ORIGINS.
export function createCorsMiddleware(env = process.env) {
  const allowedOrigins = new Set(parseAllowedOrigins(env.ALLOWED_ORIGINS));

  return cors({
    origin(origin, callback) {
      // Permite requests sin Origin (curl/tests locales) o de orígenes autorizados.
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      // Origen no autorizado: se rechaza el CORS (sin cabecera Allow-Origin).
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  });
}

// Recorre recursivamente el valor y devuelve true si encuentra claves NoSQL peligrosas ($ o .).
export function containsUnsafeNoSqlKeys(value) {
  if (!value || typeof value !== 'object') return false;

  if (Array.isArray(value)) {
    return value.some((item) => containsUnsafeNoSqlKeys(item));
  }

  for (const key of Object.keys(value)) {
    // Bloquea operadores MongoDB ($ne, $gt...) y rutas con punto (ej. "a.b").
    if (key.startsWith('$') || key.includes('.')) {
      return true;
    }
    if (containsUnsafeNoSqlKeys(value[key])) {
      return true;
    }
  }

  return false;
}

// Middleware: rechaza la petición con 400 si body/query/params contienen claves NoSQL peligrosas.
export function noSqlSanitizer(req, res, next) {
  if (
    containsUnsafeNoSqlKeys(req.body) ||
    containsUnsafeNoSqlKeys(req.query) ||
    containsUnsafeNoSqlKeys(req.params)
  ) {
    return res.status(400).json({
      ok: false,
      error: 'Solicitud rechazada: contiene operadores o claves no permitidas.'
    });
  }

  return next();
}

// Crea el limitador para endpoints financieros; devuelve 429 al exceder el máximo.
export function createFinancialRateLimiter({
  enabled = isRateLimitEnabled(),
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  limit = DEFAULT_RATE_LIMIT_MAX
} = {}) {
  if (!enabled) {
    // Modo desactivado (tests/ZAP): deja pasar sin limitar.
    return (_req, _res, next) => next();
  }

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      error: 'Demasiadas solicitudes en este endpoint. Intenta nuevamente más tarde.'
    }
  });
}

// Aplica todos los controles de seguridad a la app Express (orden importa).
export function applySecurityMiddlewares(app, options = {}) {
  const env = options.env || process.env;
  const rateLimitOptions = {
    enabled: options.rateLimit?.enabled ?? isRateLimitEnabled(env),
    windowMs: options.rateLimit?.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS,
    limit: options.rateLimit?.limit ?? DEFAULT_RATE_LIMIT_MAX
  };

  app.disable('x-powered-by'); // Oculta la tecnología del servidor.
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(env));
  app.use(express.json({ limit: '100kb' })); // Límite de body para mitigar payloads grandes.
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(noSqlSanitizer); // Bloquea inyección NoSQL antes de llegar a rutas.

  // Rate limit solo en operaciones financieras sensibles.
  const financialLimiter = createFinancialRateLimiter(rateLimitOptions);
  app.use('/api/deuna/transferencia', financialLimiter);
  app.use('/api/deuna/recarga', financialLimiter);
}
