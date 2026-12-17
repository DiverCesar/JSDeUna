import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';

// Mocks de colecciones: permiten verificar que una entrada maliciosa NO llegue a la BD.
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

// Mock del módulo de BD antes de importar la app (ESM).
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

describe('Casos borde y seguridad ofensiva', () => {
  // App de prueba con rate limit desactivado para aislar los casos ofensivos.
  const app = createApp({ env: { ENABLE_RATE_LIMIT: 'false' } });

  beforeEach(() => {
    jest.clearAllMocks(); // Limpia contadores entre pruebas.
  });

  describe('Prevención de inyección NoSQL anidada', () => {
    test('detecta operadores MongoDB y claves con punto en niveles profundos', () => {
      // Operador $ne anidado => debe detectarse (true).
      expect(
        containsUnsafeNoSqlKeys({
          filtro: { usuario: { credenciales: { $ne: null } } }
        })
      ).toBe(true);

      // Operador $where dentro de un arreglo => debe detectarse (true).
      expect(
        containsUnsafeNoSqlKeys({
          movimientos: [{ detalle: { $where: 'sleep(100)' } }]
        })
      ).toBe(true);

      // Clave con punto (ruta peligrosa) => debe detectarse (true).
      expect(
        containsUnsafeNoSqlKeys({
          perfil: { 'cuenta.saldo': 9999 }
        })
      ).toBe(true);

      // Objeto limpio sin operadores ni puntos => seguro (false).
      expect(
        containsUnsafeNoSqlKeys({
          perfil: { nombre: 'Ana Perez', etiquetas: ['ahorro', 'personal'] }
        })
      ).toBe(false);
    });

    // Casos ofensivos: payload anidado en body de distintos endpoints.
    test.each([
      {
        label: '$gt anidado en origen de transferencia',
        method: 'post',
        path: '/api/deuna/transferencia',
        body: { origen: { auth: { $gt: '' } }, destino: '0987654321', monto: 10 }
      },
      {
        label: '$regex anidado dentro de arreglo en recarga',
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
        label: 'clave con punto anidada en cliente',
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
        label: '$ne anidado en actualización de cuenta',
        method: 'put',
        path: '/api/deuna/cuentas/1',
        body: { alias: { $ne: '' } }
      }
    ])('bloquea $label con HTTP 400 antes de tocar la BD', async ({ method, path, body }) => {
      const res = await request(app)[method](path).send(body);

      // Respuesta esperada: rechazo controlado.
      expect(res.status).toBe(400);
      expect(res.body.ok).toBe(false);
      // Garantía clave: no se ejecutó ninguna operación de BD.
      expect(mockClientes.findOne).not.toHaveBeenCalled();
      expect(mockCuentas.findOne).not.toHaveBeenCalled();
      expect(mockCuentas.updateOne).not.toHaveBeenCalled();
      expect(mockTransacciones.insertOne).not.toHaveBeenCalled();
    });

    test('bloquea operadores NoSQL y claves con punto en query string', async () => {
      // Operador en query (?filtro[email][$ne]=admin) => 400.
      const operatorQuery = await request(app).get('/api/deuna/clientes?filtro[email][$ne]=admin');
      expect(operatorQuery.status).toBe(400);
      expect(operatorQuery.body.ok).toBe(false);

      // Clave con punto en query (?filtro[cliente.saldo]=0) => 400 (patrón tipo Spring4Shell/ZAP).
      const dottedQuery = await request(app).get('/api/deuna/cuentas?filtro[cliente.saldo]=0');
      expect(dottedQuery.status).toBe(400);
      expect(dottedQuery.body.ok).toBe(false);
    });
  });

  describe('Intentos de XSS en campos nombre y alias', () => {
    // Payloads XSS típicos (script, evento onerror/onload, atributo inyectado).
    const xssPayloads = [
      '<script>alert("xss")</script>',
      '<img src=x onerror=alert(1)>',
      '"><svg onload=alert(1)>',
      "Alias' onclick='alert(1)"
    ];

    test.each(xssPayloads)(
      'mantiene respuesta JSON y neutraliza el payload XSS %s al renderizar',
      async (payload) => {
        // La API recibe el texto y responde JSON (no ejecuta HTML).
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

        // escapeHtml convierte < > en entidades, evitando que el navegador ejecute el payload.
        const escaped = escapeHtml(payload);
        expect(escaped).not.toContain('<');
        expect(escaped).not.toContain('>');

        // Simula render de tabla de clientes: no debe inyectar tags ejecutables.
        const mockTbody = { innerHTML: '' };
        renderClientesTable(mockTbody, [
          { id: 99, nombre: payload, email: 'xss.cliente@test.com', telefono: '0991112233' }
        ]);
        expect(mockTbody.innerHTML).not.toContain('<script');
        expect(mockTbody.innerHTML).not.toContain('<img');
        expect(mockTbody.innerHTML).not.toContain('<svg');
        expect(mockTbody.innerHTML).toContain(escaped);

        // Simula render de tarjetas de cuenta: mismo resultado seguro.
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

    test('aplica CSP sin unsafe-inline en el HTML como defensa en profundidad', async () => {
      const htmlRes = await request(app).get('/');
      const csp = htmlRes.headers['content-security-policy'];

      // Si un XSS llegara al DOM, la CSP bloquea scripts inline/eval.
      expect(htmlRes.status).toBe(200);
      expect(csp).toContain("default-src 'self'");
      expect(csp).not.toContain('unsafe-inline');
      expect(csp).not.toContain('unsafe-eval');
    });

    test('rechaza nombre no-string y alias malformado con HTTP 400', async () => {
      // nombre numérico => inválido (400).
      const badNombre = await request(app).post('/api/deuna/clientes').send({
        nombre: 12345,
        email: 'valid@test.com',
        telefono: '0991234567'
      });
      expect(badNombre.status).toBe(400);

      // alias vacío/espacios => inválido (400).
      const emptyAlias = await request(app).post('/api/deuna/cuentas').send({
        numero_cuenta: '0991234567',
        alias: '   ',
        saldo: 10
      });
      expect(emptyAlias.status).toBe(400);
    });
  });

  describe('Montos en cero, negativos o inválidos en transferencias y recargas', () => {
    // Valores inválidos: cero, negativos, strings numéricos, texto y null.
    const invalidAmounts = [0, -0.01, -1, -500, '0', '-25', 'abc', null];

    test.each(invalidAmounts)(
      'rechaza transferencia con monto inválido=%p (HTTP 400) sin alterar saldos',
      async (monto) => {
        const res = await request(app).post('/api/deuna/transferencia').send({
          origen: '0991234567',
          destino: '0987654321',
          monto
        });

        // Rechazo de negocio.
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toMatch(/monto inválido|Datos incompletos/i);
        // Sin efectos secundarios en BD.
        expect(mockCuentas.findOne).not.toHaveBeenCalled();
        expect(mockCuentas.updateOne).not.toHaveBeenCalled();
        expect(mockTransacciones.insertOne).not.toHaveBeenCalled();
      }
    );

    test.each(invalidAmounts)(
      'rechaza recarga con monto inválido=%p (HTTP 400) sin alterar saldos',
      async (monto) => {
        const res = await request(app).post('/api/deuna/recarga').send({
          numero_cuenta: '0991234567',
          numero_tarjeta: '4111222233334444',
          monto
        });

        // Rechazo de negocio.
        expect(res.status).toBe(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toMatch(/monto inválido|Datos incompletos/i);
        // Sin efectos secundarios en BD.
        expect(mockCuentas.findOne).not.toHaveBeenCalled();
        expect(mockCuentas.updateOne).not.toHaveBeenCalled();
        expect(mockTransacciones.insertOne).not.toHaveBeenCalled();
      }
    );
  });
});
