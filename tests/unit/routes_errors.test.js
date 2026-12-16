import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { ObjectId } from 'mongodb';
import request from 'supertest';

const mockGetCollections = jest.fn();
const mockSeedDatabase = jest.fn();

jest.unstable_mockModule('../../src/db/index.js', () => ({
  getCollections: mockGetCollections,
  seedDatabase: mockSeedDatabase,
  connectToDatabase: jest.fn(),
  closeDatabase: jest.fn()
}));

const { createApp } = await import('../../src/app.js');
const clienteService = await import('../../src/services/clienteService.js');
const cuentaService = await import('../../src/services/cuentaService.js');
const tarjetaService = await import('../../src/services/tarjetaService.js');
const transaccionService = await import('../../src/services/transaccionService.js');
const deunaService = await import('../../src/services/deunaService.js');

const app = createApp();

function createCursorMock(items = []) {
  const cursor = {
    sort: jest.fn(() => cursor),
    skip: jest.fn(() => cursor),
    limit: jest.fn(() => cursor),
    toArray: jest.fn(async () => items)
  };
  return cursor;
}

describe('HTTP 500 error branches and service edge cases', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Express app setup and SPA fallback', () => {
    test('serves index.html on root and unknown paths without x-powered-by header', async () => {
      const rootRes = await request(app).get('/');
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers['x-powered-by']).toBeUndefined();
      expect(rootRes.text).toContain('<!DOCTYPE html>');

      const spaRes = await request(app).get('/vista-desconocida');
      expect(spaRes.status).toBe(200);
      expect(spaRes.text).toContain('<!DOCTYPE html>');
    });
  });

  describe('500 responses when database fails across all routes', () => {
    beforeEach(() => {
      mockGetCollections.mockRejectedValue(new Error('DB connection lost'));
      mockSeedDatabase.mockRejectedValue(new Error('Seed failure'));
    });

    test('clienteRoutes returns 500 on every endpoint', async () => {
      const responses = await Promise.all([
        request(app).get('/api/deuna/clientes'),
        request(app).get('/api/deuna/clientes/1'),
        request(app).post('/api/deuna/clientes').send({
          nombre: 'Ana Perez',
          email: 'ana@test.com',
          telefono: '0991234567'
        }),
        request(app).put('/api/deuna/clientes/1').send({ nombre: 'Ana Maria' }),
        request(app).delete('/api/deuna/clientes/1')
      ]);

      for (const res of responses) {
        expect(res.status).toBe(500);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toBe('DB connection lost');
      }
    });

    test('cuentaRoutes returns 500 on every endpoint', async () => {
      const responses = await Promise.all([
        request(app).get('/api/deuna/cuentas'),
        request(app).get('/api/deuna/cuentas/1'),
        request(app).post('/api/deuna/cuentas').send({
          numero_cuenta: '0991234567',
          alias: 'ana'
        }),
        request(app).put('/api/deuna/cuentas/1').send({ alias: 'ana2' }),
        request(app).delete('/api/deuna/cuentas/1')
      ]);

      for (const res of responses) {
        expect(res.status).toBe(500);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toBe('DB connection lost');
      }
    });

    test('tarjetaRoutes returns 500 on every endpoint', async () => {
      const responses = await Promise.all([
        request(app).get('/api/deuna/tarjetas'),
        request(app).get('/api/deuna/tarjetas/1'),
        request(app).post('/api/deuna/tarjetas').send({
          cliente_id: 1,
          numero_tarjeta: '4111222233334444',
          banco: 'Banco Pichincha',
          fecha_expiracion: '12/30'
        }),
        request(app).put('/api/deuna/tarjetas/1').send({ banco: 'Produbanco' }),
        request(app).delete('/api/deuna/tarjetas/1')
      ]);

      for (const res of responses) {
        expect(res.status).toBe(500);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toBe('DB connection lost');
      }
    });

    test('transaccionRoutes returns 500 on every endpoint', async () => {
      const responses = await Promise.all([
        request(app).get('/api/deuna/transacciones'),
        request(app).get('/api/deuna/transacciones/1'),
        request(app).post('/api/deuna/transacciones').send({
          quien: 'Ana',
          origen: '001',
          destino: '002',
          monto: 10,
          tipo: 'transferencia'
        }),
        request(app).put('/api/deuna/transacciones/1').send({ estado: 'FALLIDA' }),
        request(app).delete('/api/deuna/transacciones/1')
      ]);

      for (const res of responses) {
        expect(res.status).toBe(500);
        expect(res.body.ok).toBe(false);
        expect(res.body.error).toBe('DB connection lost');
      }
    });

    test('deunaRoutes returns 500 on seed, transferencia and recarga', async () => {
      const seedRes = await request(app).post('/api/deuna/seed');
      expect(seedRes.status).toBe(500);
      expect(seedRes.body.error).toBe('Seed failure');

      const transferRes = await request(app).post('/api/deuna/transferencia').send({
        origen: '001',
        destino: '002',
        monto: 10
      });
      expect(transferRes.status).toBe(500);
      expect(transferRes.body.error).toBe('DB connection lost');

      const rechargeRes = await request(app).post('/api/deuna/recarga').send({
        numero_cuenta: '001',
        numero_tarjeta: '4111222233334444',
        monto: 10
      });
      expect(rechargeRes.status).toBe(500);
      expect(rechargeRes.body.error).toBe('DB connection lost');
    });
  });

  describe('service edge branches with mocked collections', () => {
    test('handles null identifiers and empty collections on auto-increment', async () => {
      const insertedId = new ObjectId();
      const emptyCollection = {
        find: jest.fn(() => createCursorMock([])),
        findOne: jest.fn(async () => null),
        countDocuments: jest.fn(async () => 0),
        insertOne: jest.fn(async () => ({ insertedId })),
        deleteOne: jest.fn(async () => ({ deletedCount: 0 }))
      };

      mockGetCollections.mockResolvedValue({
        clientes: emptyCollection,
        cuentas: emptyCollection,
        tarjetas: emptyCollection,
        transacciones: emptyCollection
      });

      expect(await clienteService.getCliente(null)).toBeNull();
      expect((await clienteService.updateCliente(null, {})).status).toBe(400);
      expect((await clienteService.deleteCliente(null)).status).toBe(400);

      expect(await cuentaService.getCuenta(null)).toBeNull();
      expect(await cuentaService.getCuenta('   ')).toBeNull();

      expect(await tarjetaService.getTarjeta(null)).toBeNull();
      expect((await tarjetaService.updateTarjeta(null, {})).status).toBe(400);
      expect((await tarjetaService.deleteTarjeta(null)).status).toBe(400);

      expect(await transaccionService.getTransaccion(null)).toBeNull();

      const firstCliente = await clienteService.createCliente({
        nombre: 'Primero Uno',
        email: 'primero@test.com',
        telefono: '0991111111'
      });
      expect(firstCliente.status).toBe(201);
      expect(firstCliente.cliente.id).toBe(1);

      const firstCuenta = await cuentaService.createCuenta({
        numero_cuenta: 'CTA-001',
        alias: 'primera'
      });
      expect(firstCuenta.status).toBe(201);
      expect(firstCuenta.cuenta.id).toBe(1);

      const firstTx = await transaccionService.createTransaccion({
        quien: 'Primero',
        origen: 'CTA-001',
        destino: 'CTA-002',
        monto: 15,
        tipo: 'transferencia'
      });
      expect(firstTx.status).toBe(201);
      expect(firstTx.transaccion.id).toBe(1);

      const paginatedClientes = await clienteService.listAllClientes({ page: 1, limit: 2 });
      expect(paginatedClientes.totalPages).toBe(1);

      const paginatedTarjetas = await tarjetaService.listAllTarjetas({ page: 1, limit: 2 });
      expect(paginatedTarjetas.totalPages).toBe(1);
    });

    test('handles race-condition deletedCount 0 on deleteCliente and deleteTarjeta and card auto-id 1', async () => {
      const existingId = new ObjectId();
      const clientesCol = {
        findOne: jest.fn(async () => ({ _id: existingId, id: 1 })),
        deleteOne: jest.fn(async () => ({ deletedCount: 0 }))
      };
      const cuentasCol = {
        countDocuments: jest.fn(async () => 0),
        find: jest.fn(() => createCursorMock([{ _id: existingId, id: 1 }]))
      };
      const tarjetasCol = {
        countDocuments: jest.fn(async () => 0),
        findOne: jest.fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ _id: existingId, id: 1 }),
        find: jest.fn(() => createCursorMock([])),
        insertOne: jest.fn(async () => ({ insertedId: existingId })),
        deleteOne: jest.fn(async () => ({ deletedCount: 0 }))
      };
      const transaccionesCol = {
        find: jest.fn(() => createCursorMock([{ _id: existingId, id: 1 }]))
      };

      mockGetCollections.mockResolvedValue({
        clientes: clientesCol,
        cuentas: cuentasCol,
        tarjetas: tarjetasCol,
        transacciones: transaccionesCol
      });

      const createdCard = await tarjetaService.createTarjeta({
        cliente_id: 1,
        numero_tarjeta: '4111222233334444',
        banco: 'Banco Pichincha',
        fecha_expiracion: '12/30'
      });
      expect(createdCard.status).toBe(201);
      expect(createdCard.tarjeta.id).toBe(1);

      const delCliente = await clienteService.deleteCliente(1);
      expect(delCliente.status).toBe(404);

      const delTarjeta = await tarjetaService.deleteTarjeta(1);
      expect(delTarjeta.status).toBe(404);

      const data = await deunaService.listData();
      expect(data.cuentas).toHaveLength(1);
      expect(data.tarjetas).toHaveLength(0);
      expect(data.transacciones).toHaveLength(1);
    });
  });
});
