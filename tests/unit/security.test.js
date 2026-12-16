import { describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';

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

describe('AppSec security configuration', () => {
  describe('Helmet headers and x-powered-by removal', () => {
    test('sets strict CSP, X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy and hides x-powered-by', async () => {
      const app = createApp();
      const res = await request(app).get('/');

      expect(res.status).toBe(200);
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('no-referrer');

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

  describe('CORS restrictions via ALLOWED_ORIGINS', () => {
    test('parseAllowedOrigins defaults to localhost:3000 and splits comma-separated lists', () => {
      expect(parseAllowedOrigins(undefined)).toEqual(['http://localhost:3000']);
      expect(parseAllowedOrigins('http://localhost:3000, https://deuna.local ')).toEqual([
        'http://localhost:3000',
        'https://deuna.local'
      ]);
    });

    test('allows configured origins and blocks unauthorized origins', async () => {
      const app = createApp({
        env: {
          ALLOWED_ORIGINS: 'http://localhost:3000,https://app.deuna.local',
          ENABLE_RATE_LIMIT: 'false'
        }
      });

      const allowedRes = await request(app)
        .get('/')
        .set('Origin', 'https://app.deuna.local');
      expect(allowedRes.headers['access-control-allow-origin']).toBe('https://app.deuna.local');

      const blockedRes = await request(app)
        .get('/')
        .set('Origin', 'https://attacker.example');
      expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('NoSQL injection sanitizer', () => {
    test('detects dangerous keys recursively in objects and arrays', () => {
      expect(containsUnsafeNoSqlKeys(null)).toBe(false);
      expect(containsUnsafeNoSqlKeys('ana.perez@deuna.test')).toBe(false);
      expect(containsUnsafeNoSqlKeys({ email: 'ana.perez@deuna.test' })).toBe(false);
      expect(containsUnsafeNoSqlKeys({ $ne: null })).toBe(true);
      expect(containsUnsafeNoSqlKeys({ origen: { $gt: '' } })).toBe(true);
      expect(containsUnsafeNoSqlKeys({ items: [{ $where: '1' }] })).toBe(true);
      expect(containsUnsafeNoSqlKeys({ 'saldo.extra': 100 })).toBe(true);
    });

    test('blocks NoSQL injection payloads in body and query with HTTP 400', async () => {
      const app = createApp();

      const bodyInjection = await request(app)
        .post('/api/deuna/transferencia')
        .send({ origen: { $ne: null }, destino: '0987654321', monto: 10 });
      expect(bodyInjection.status).toBe(400);
      expect(bodyInjection.body.ok).toBe(false);

      const dotKeyInjection = await request(app)
        .post('/api/deuna/clientes')
        .send({ 'cliente.admin': true, nombre: 'Ana', email: 'ana@test.com', telefono: '0991234567' });
      expect(dotKeyInjection.status).toBe(400);
      expect(dotKeyInjection.body.ok).toBe(false);

      const queryInjection = await request(app).get('/api/deuna/clientes?email[$ne]=null');
      expect(queryInjection.status).toBe(400);
      expect(queryInjection.body.ok).toBe(false);
    });

    test('blocks unsafe keys in req.params and allows safe params', () => {
      const next = jest.fn();
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));

      noSqlSanitizer({ body: {}, query: {}, params: { $id: '1' } }, { status }, next);
      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();

      noSqlSanitizer({ body: {}, query: {}, params: { id: 'ana.perez@deuna.test' } }, { status }, next);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  describe('Rate limiting on financial endpoints', () => {
    test('isRateLimitEnabled defaults to true and can be disabled via env', () => {
      expect(isRateLimitEnabled({})).toBe(true);
      expect(isRateLimitEnabled({ ENABLE_RATE_LIMIT: 'true' })).toBe(true);
      expect(isRateLimitEnabled({ ENABLE_RATE_LIMIT: 'false' })).toBe(false);
    });

    test('returns 429 on /api/deuna/transferencia and /api/deuna/recarga when active', async () => {
      const app = createApp({
        env: { ENABLE_RATE_LIMIT: 'true' },
        rateLimit: { enabled: true, limit: 2, windowMs: 60000 }
      });

      const first = await request(app).post('/api/deuna/transferencia').send({});
      const second = await request(app).post('/api/deuna/recarga').send({});
      const third = await request(app).post('/api/deuna/transferencia').send({});

      expect(first.status).toBe(400);
      expect(second.status).toBe(400);
      expect(third.status).toBe(429);
      expect(third.body.ok).toBe(false);
    });
  });

  describe('JSON body size limit', () => {
    test('rejects JSON payloads larger than 100kb with HTTP 413', async () => {
      const app = createApp();
      const oversizedPayload = { nombre: 'A'.repeat(120 * 1024) };

      const res = await request(app)
        .post('/api/deuna/clientes')
        .send(oversizedPayload);

      expect(res.status).toBe(413);
    });
  });
});
