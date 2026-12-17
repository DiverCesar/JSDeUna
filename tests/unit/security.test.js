import { describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';

// Mock de BD: evita conexión real a MongoDB y permite controlar respuestas.
jest.unstable_mockModule('../../src/db/index.js', () => ({
  getCollections: jest.fn(async () => ({
    clientes: { findOne: jest.fn(async () => null) },
    cuentas: { findOne: jest.fn(async () => null) },
    tarjetas: { findOne: jest.fn(async () => null) },
    transacciones: { insertOne: jest.fn(async () => ({ insertedId: '1' })) }
  })),
  seedDatabase: jest.fn(async () => ({ message: 'Database seeded successfully' })),
  connectToDatabase: jest.fn(),
  closeDatabase: jest.fn()
}));

const { createApp } = await import('../../src/app.js');
const {
  containsUnsafeNoSqlKeys,
  isRateLimitEnabled,
  noSqlSanitizer,
  parseAllowedOrigins
} = await import('../../src/config/security.js');

describe('Configuración de seguridad AppSec', () => {
  describe('Cabeceras Helmet y ocultamiento de x-powered-by', () => {
    test('aplica CSP estricta, X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy y oculta x-powered-by', async () => {
      const app = createApp();
      const res = await request(app).get('/'); // Petición real al entrypoint HTML.

      // Verifica endurecimiento de cabeceras HTTP (lo que ve ZAP/navegador).
      expect(res.status).toBe(200);
      expect(res.headers['x-powered-by']).toBeUndefined(); // No expone tecnología.
      expect(res.headers['x-content-type-options']).toBe('nosniff'); // Anti MIME sniffing.
      expect(res.headers['x-frame-options']).toBe('DENY'); // Anti clickjacking.
      expect(res.headers['referrer-policy']).toBe('no-referrer');

      // CSP: permite solo orígenes necesarios y bloquea vectores comunes (object/frame/inline).
      const csp = res.headers['content-security-policy'];
      expect(csp).toBeDefined();
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain(
        "script-src 'self' https://cdn.tailwindcss.com https://unpkg.com/vue@3.5.22/dist/vue.global.js"
      );
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
    });
  });

  describe('Restricción CORS por ALLOWED_ORIGINS', () => {
    test('parseAllowedOrigins usa localhost:3000 por defecto y separa la lista por comas', () => {
      // Sin config => origen local por defecto.
      expect(parseAllowedOrigins(undefined)).toEqual(['http://localhost:3000']);
      // Con config CSV => devuelve arreglo normalizado (trim).
      expect(parseAllowedOrigins('http://localhost:3000, https://deuna.local ')).toEqual([
        'http://localhost:3000',
        'https://deuna.local'
      ]);
    });

    test('permite orígenes configurados y bloquea orígenes no autorizados', async () => {
      const app = createApp({
        env: {
          ALLOWED_ORIGINS: 'http://localhost:3000,https://app.deuna.local',
          ENABLE_RATE_LIMIT: 'false'
        }
      });

      // Origen permitido: CORS devuelve el mismo origen.
      const allowedRes = await request(app)
        .get('/')
        .set('Origin', 'https://app.deuna.local');
      expect(allowedRes.headers['access-control-allow-origin']).toBe('https://app.deuna.local');

      // Origen atacante: no se devuelve cabecera Access-Control-Allow-Origin.
      const blockedRes = await request(app)
        .get('/')
        .set('Origin', 'https://attacker.example');
      expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('Sanitizador contra inyección NoSQL', () => {
    test('detecta claves peligrosas de forma recursiva en objetos y arreglos', () => {
      // Casos seguros: no hay operadores ni claves con punto.
      expect(containsUnsafeNoSqlKeys(null)).toBe(false);
      expect(containsUnsafeNoSqlKeys('ana.perez@deuna.test')).toBe(false);
      expect(containsUnsafeNoSqlKeys({ email: 'ana.perez@deuna.test' })).toBe(false);
      // Casos maliciosos: operador Mongo ($...) o clave con punto.
      expect(containsUnsafeNoSqlKeys({ $ne: null })).toBe(true);
      expect(containsUnsafeNoSqlKeys({ origen: { $gt: '' } })).toBe(true);
      expect(containsUnsafeNoSqlKeys({ items: [{ $where: '1' }] })).toBe(true);
      expect(containsUnsafeNoSqlKeys({ 'saldo.extra': 100 })).toBe(true);
    });

    test('bloquea payloads de inyección NoSQL en body y query con HTTP 400', async () => {
      const app = createApp();

      // Inyección en body ($ne) => 400 y ok:false.
      const bodyInjection = await request(app)
        .post('/api/deuna/transferencia')
        .send({ origen: { $ne: null }, destino: '0987654321', monto: 10 });
      expect(bodyInjection.status).toBe(400);
      expect(bodyInjection.body.ok).toBe(false);

      // Clave con punto en body => 400 (evita rutas tipo "campo.admin").
      const dotKeyInjection = await request(app)
        .post('/api/deuna/clientes')
        .send({ 'cliente.admin': true, nombre: 'Ana', email: 'ana@test.com', telefono: '0991234567' });
      expect(dotKeyInjection.status).toBe(400);
      expect(dotKeyInjection.body.ok).toBe(false);

      // Inyección en query string => 400.
      const queryInjection = await request(app).get('/api/deuna/clientes?email[$ne]=null');
      expect(queryInjection.status).toBe(400);
      expect(queryInjection.body.ok).toBe(false);
    });

    test('bloquea claves inseguras en req.params y permite params seguros', () => {
      const next = jest.fn();
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));

      // Param con operador ($id) => responde 400 y NO llama next().
      noSqlSanitizer({ body: {}, query: {}, params: { $id: '1' } }, { status }, next);
      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();

      // Param seguro (valor con punto como email) => deja pasar (next()).
      noSqlSanitizer({ body: {}, query: {}, params: { id: 'ana.perez@deuna.test' } }, { status }, next);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  describe('Rate limiting en endpoints financieros', () => {
    test('isRateLimitEnabled devuelve true por defecto y se desactiva por env', () => {
      expect(isRateLimitEnabled({})).toBe(true); // Por defecto activo.
      expect(isRateLimitEnabled({ ENABLE_RATE_LIMIT: 'true' })).toBe(true);
      expect(isRateLimitEnabled({ ENABLE_RATE_LIMIT: 'false' })).toBe(false); // Único valor que lo apaga.
    });

    test('devuelve 429 en /api/deuna/transferencia y /api/deuna/recarga al exceder el límite', async () => {
      // Límite forzado a 2 solicitudes para probar el bloqueo.
      const app = createApp({
        env: { ENABLE_RATE_LIMIT: 'true' },
        rateLimit: { enabled: true, limit: 2, windowMs: 60000 }
      });

      const first = await request(app).post('/api/deuna/transferencia').send({});
      const second = await request(app).post('/api/deuna/recarga').send({});
      const third = await request(app).post('/api/deuna/transferencia').send({}); // Excede límite.

      expect(first.status).toBe(400); // Pasa el rate limit, falla por validación de negocio.
      expect(second.status).toBe(400);
      expect(third.status).toBe(429); // Bloqueado por rate limit.
      expect(third.body.ok).toBe(false);
    });
  });

  describe('Límite de tamaño del body JSON', () => {
    test('rechaza payloads JSON mayores a 100kb con HTTP 413', async () => {
      const app = createApp();
      const oversizedPayload = { nombre: 'A'.repeat(120 * 1024) }; // > 100kb.

      const res = await request(app)
        .post('/api/deuna/clientes')
        .send(oversizedPayload);

      expect(res.status).toBe(413); // Payload Too Large.
    });
  });
});
