import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';

const mockClientes = {
  findOne: jest.fn(async () => null),
  find: jest.fn(() => ({
    sort: () => ({
      limit: () => ({
        toArray: async () => []
      }),
      toArray: async () => []
    })
  })),
  insertOne: jest.fn(async () => ({ insertedId: 'mock-cliente-id' }))
};

const mockCuentas = {
  findOne: jest.fn(async () => null),
  find: jest.fn(() => ({
    sort: () => ({
      limit: () => ({
        toArray: async () => []
      })
    }),
    toArray: async () => []
  })),
  insertOne: jest.fn(async () => ({ insertedId: 'mock-cuenta-id' })),
  updateOne: jest.fn(async () => ({ modifiedCount: 1 }))
};

const mockTarjetas = {
  findOne: jest.fn(async () => null)
};

const mockTransacciones = {
  insertOne: jest.fn(async () => ({ insertedId: 'mock-tx-id' }))
};

jest.unstable_mockModule('../../src/db/index.js', () => ({
  getCollections: jest.fn(async () => ({
    clientes: mockClientes,
    cuentas: mockCuentas,
    tarjetas: mockTarjetas,
    transacciones: mockTransacciones
  })),
  seedDatabase: jest.fn(async () => ({ message: 'Database seeded successfully' })),
  connectToDatabase: jest.fn(),
  closeDatabase: jest.fn()
}));

const { createApp } = await import('../../src/app.js');
const { containsUnsafeNoSqlKeys } = await import('../../src/config/security.js');
const { escapeHtml, renderAccountCards, renderClientesTable } = await import('../../public/js/ui.js');

describe('Security edge cases and offensive input handling', () => {
  const app = createApp({ env: { ENABLE_RATE_LIMIT: 'false' } });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Nested NoSQL injection prevention', () => {
    test('detects MongoDB operators and dotted keys at deep nesting levels', () => {
      expect(
        containsUnsafeNoSqlKeys({
          filtro: { usuario: { credenciales: { $ne: null } } }
        })
      ).toBe(true);

      expect(
        containsUnsafeNoSqlKeys({
          movimientos: [{ detalle: { $where: 'sleep(100)' } }]
        })
      ).toBe(true);

      expect(
        containsUnsafeNoSqlKeys({
          perfil: { 'cuenta.saldo': 9999 }
        })
      ).toBe(true);

      expect(
        containsUnsafeNoSqlKeys({
          perfil: { nombre: 'Ana Perez', etiquetas: ['ahorro', 'personal'] }
        })
      ).toBe(false);
    });

    test.each([
      {
        label: 'nested $gt in transferencia origen',
        method: 'post',
        path: '/api/deuna/transferencia',
        body: { origen: { auth: { $gt: '' } }, destino: '0987654321', monto: 10 }
      },
      {
        label: 'nested $regex inside array in recarga',
        method: 'post',
        path: '/api/deuna/recarga',
        body: {
          numero_cuenta: '0991234567',
          numero_tarjeta: '4111222233334444',
          monto: 10,
          extra: [{ filtro: { $regex: '.*' } }]
        }
      },
      {
        label: 'nested dotted key in clientes body',
        method: 'post',
        path: '/api/deuna/clientes',
        body: {
          nombre: 'Usuario',
          email: 'usuario@test.com',
          telefono: '0991234567',
          meta: { 'rol.admin': true }
        }
      },
      {
        label: 'nested $ne in cuentas update',
        method: 'put',
        path: '/api/deuna/cuentas/1',
        body: { alias: { $ne: '' } }
      }
    ])('blocks $label with HTTP 400 before touching database', async ({ method, path, body }) => {
      const res = await request(app)[method](path).send(body);

      expect(res.status).toBe(400);
      expect(res.body.ok).toBe(false);
      expect(mockClientes.findOne).not.toHaveBeenCalled();
      expect(mockCuentas.findOne).not.toHaveBeenCalled();
      expect(mockCuentas.updateOne).not.toHaveBeenCalled();
      expect(mockTransacciones.insertOne).not.toHaveBeenCalled();
    });

    test('blocks nested NoSQL operators and dotted keys in query string', async () => {
      const operatorQuery = await request(app).get('/api/deuna/clientes?filtro[email][$ne]=admin');
      expect(operatorQuery.status).toBe(400);
      expect(operatorQuery.body.ok).toBe(false);

      const dottedQuery = await request(app).get('/api/deuna/cuentas?filtro[cliente.saldo]=0');
      expect(dottedQuery.status).toBe(400);
      expect(dottedQuery.body.ok).toBe(false);
    });
  });

  describe('XSS attempts in nombre and alias fields', () => {
    const xssPayloads = [
      '<script>alert("xss")</script>',
      '<img src=x onerror=alert(1)>',
      '"><svg onload=alert(1)>',
      "Alias' onclick='alert(1)"
    ];

    test.each(xssPayloads)(
      'keeps API responses as application/json and neutralizes XSS payload %s when rendered',
      async (payload) => {
        const clienteRes = await request(app).post('/api/deuna/clientes').send({
          nombre: payload,
          email: 'xss.cliente@test.com',
          telefono: '0991112233'
        });

        expect(clienteRes.status).toBe(201);
        expect(clienteRes.headers['content-type']).toMatch(/application\/json/);

        const cuentaRes = await request(app).post('/api/deuna/cuentas').send({
          cliente_id: 1,
          numero_cuenta: '0990001112',
          alias: payload,
          saldo: 50
        });

        expect(cuentaRes.status).toBe(201);
        expect(cuentaRes.headers['content-type']).toMatch(/application\/json/);

        const escaped = escapeHtml(payload);
        expect(escaped).not.toContain('<');
        expect(escaped).not.toContain('>');

        const mockTbody = { innerHTML: '' };
        renderClientesTable(mockTbody, [
          { id: 99, nombre: payload, email: 'xss.cliente@test.com', telefono: '0991112233' }
        ]);
        expect(mockTbody.innerHTML).not.toContain('<script');
        expect(mockTbody.innerHTML).not.toContain('<img');
        expect(mockTbody.innerHTML).not.toContain('<svg');
        expect(mockTbody.innerHTML).toContain(escaped);

        const mockCards = { innerHTML: '' };
        renderAccountCards(mockCards, [
          { numero_cuenta: '0990001112', alias: payload, saldo: 50, estado_cuenta: 'ACTIVA', banco: 'Deuna' }
        ]);
        expect(mockCards.innerHTML).not.toContain('<script');
        expect(mockCards.innerHTML).not.toContain('<img');
        expect(mockCards.innerHTML).not.toContain('<svg');
        expect(mockCards.innerHTML).toContain(escaped);
      }
    );

    test('enforces CSP without unsafe-inline on HTML entry point as defense-in-depth', async () => {
      const htmlRes = await request(app).get('/');
      const csp = htmlRes.headers['content-security-policy'];

      expect(htmlRes.status).toBe(200);
      expect(csp).toContain("default-src 'self'");
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
    });

    test('rejects non-string values in nombre and malformed alias', async () => {
      const badNombre = await request(app).post('/api/deuna/clientes').send({
        nombre: 12345,
        email: 'valid@test.com',
        telefono: '0991234567'
      });
      expect(badNombre.status).toBe(400);

      const emptyAlias = await request(app).post('/api/deuna/cuentas').send({
        numero_cuenta: '0991234567',
        alias: '   ',
        saldo: 10
      });
      expect(emptyAlias.status).toBe(400);
    });
  });

  describe('Zero, negative and invalid amounts in transfers and recharges', () => {
    const invalidAmounts = [0, -0.01, -1, -500, '0', '-25', 'abc', null];

    test.each(invalidAmounts)(
      'rejects transferencia with invalid monto=%p (HTTP 400) without updating balances',
      async (monto) => {
        const res = await request(app).post('/api/deuna/transferencia').send({
          origen: '0991234567',
          destino: '0987654321',
          monto
        });

        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toMatch(/monto inválido|Datos incompletos/i);
        expect(mockCuentas.findOne).not.toHaveBeenCalled();
        expect(mockCuentas.updateOne).not.toHaveBeenCalled();
        expect(mockTransacciones.insertOne).not.toHaveBeenCalled();
      }
    );

    test.each(invalidAmounts)(
      'rejects recarga with invalid monto=%p (HTTP 400) without updating balances',
      async (monto) => {
        const res = await request(app).post('/api/deuna/recarga').send({
          numero_cuenta: '0991234567',
          numero_tarjeta: '4111222233334444',
          monto
        });

        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toMatch(/monto inválido|Datos incompletos/i);
        expect(mockCuentas.findOne).not.toHaveBeenCalled();
        expect(mockCuentas.updateOne).not.toHaveBeenCalled();
        expect(mockTransacciones.insertOne).not.toHaveBeenCalled();
      }
    );
  });
});
