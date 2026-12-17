import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

const DEFAULT_ALLOWED_ORIGIN = 'http://localhost:3000';
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX = 30000;

export function parseAllowedOrigins(rawOrigins) {
  const source = rawOrigins === undefined ? DEFAULT_ALLOWED_ORIGIN : rawOrigins;
  return String(source)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isRateLimitEnabled(env = process.env) {
  if (env.ENABLE_RATE_LIMIT === undefined) return true;
  return String(env.ENABLE_RATE_LIMIT).trim().toLowerCase() !== 'false';
}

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
        frameAncestors: ["'none'"]
      }
    },
    xContentTypeOptions: true,
    xFrameOptions: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' }
  });
}

export function createCorsMiddleware(env = process.env) {
  const allowedOrigins = new Set(parseAllowedOrigins(env.ALLOWED_ORIGINS));

  return cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  });
}

export function containsUnsafeNoSqlKeys(value) {
  if (!value || typeof value !== 'object') return false;

  if (Array.isArray(value)) {
    return value.some((item) => containsUnsafeNoSqlKeys(item));
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      return true;
    }
    if (containsUnsafeNoSqlKeys(value[key])) {
      return true;
    }
  }

  return false;
}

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

export function createFinancialRateLimiter({
  enabled = isRateLimitEnabled(),
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  limit = DEFAULT_RATE_LIMIT_MAX
} = {}) {
  if (!enabled) {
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

export function applySecurityMiddlewares(app, options = {}) {
  const env = options.env || process.env;
  const rateLimitOptions = {
    enabled: options.rateLimit?.enabled ?? isRateLimitEnabled(env),
    windowMs: options.rateLimit?.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS,
    limit: options.rateLimit?.limit ?? DEFAULT_RATE_LIMIT_MAX
  };

  app.disable('x-powered-by');
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(env));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(noSqlSanitizer);

  const financialLimiter = createFinancialRateLimiter(rateLimitOptions);
  app.use('/api/deuna/transferencia', financialLimiter);
  app.use('/api/deuna/recarga', financialLimiter);
}
