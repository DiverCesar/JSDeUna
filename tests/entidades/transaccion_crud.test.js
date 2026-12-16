import { afterAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('CRUD Transacciones - Rutas y servicio de transacciones', () => {
  const scope = createFixtureScope('tx');
  let txCreada;

  afterAll(async () => {
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('POST /api/deuna/transacciones crea con id explicito, auto-id y valida 400 y 409', async () => {
    const payload = scope.buildTransaccion({
      quien: 'Prueba CRUD HTTP',
      monto: 25,
      comision: 0.4,
      tipo: 'transferencia',
      estado: 'CONFIRMADA',
      motivo: 'Registro de prueba'
    });

    const res = await request(app).post('/api/deuna/transacciones').send(payload);
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.transaccion._id).toBeTruthy();
    expect(res.body.transaccion.motivo).toBe('Registro de prueba');
    txCreada = res.body.transaccion;

    const autoRes = await request(app).post('/api/deuna/transacciones').send({
      quien: 'Auto ID',
      origen: scope.nextAccountNumber(),
      destino: scope.nextAccountNumber(),
      monto: 12.5,
      tipo: 'recarga'
    });
    expect(autoRes.status).toBe(201);
    expect(autoRes.body.transaccion.id).toBeGreaterThan(0);
    scope.trackTransaccion(autoRes.body.transaccion);

    const missingFields = await request(app).post('/api/deuna/transacciones').send({
      quien: 'Incompleta'
    });
    expect(missingFields.status).toBe(400);

    const badAmount = await request(app).post('/api/deuna/transacciones').send({
      ...payload,
      id: scope.nextId(),
      monto: 0
    });
    expect(badAmount.status).toBe(400);

    const badCommission = await request(app).post('/api/deuna/transacciones').send({
      ...payload,
      id: scope.nextId(),
      comision: -1
    });
    expect(badCommission.status).toBe(400);

    const dupId = await request(app).post('/api/deuna/transacciones').send(payload);
    expect(dupId.status).toBe(409);

    const nonNumericId = await request(app).post('/api/deuna/transacciones').send({
      ...payload,
      id: 'abc'
    });
    expect(nonNumericId.status).toBe(409);
  });

  test('GET /api/deuna/transacciones lista y consulta por id, _id y devuelve 404', async () => {
    const listRes = await request(app).get('/api/deuna/transacciones');
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    expect(listRes.body.some((t) => t.id === txCreada.id)).toBe(true);

    const byId = await request(app).get(`/api/deuna/transacciones/${txCreada.id}`);
    expect(byId.status).toBe(200);
    expect(byId.body.origen).toBe(txCreada.origen);

    const byObjectId = await request(app).get(`/api/deuna/transacciones/${txCreada._id}`);
    expect(byObjectId.status).toBe(200);
    expect(byObjectId.body.id).toBe(txCreada.id);

    const missing = await request(app).get('/api/deuna/transacciones/999999999');
    expect(missing.status).toBe(404);

    const invalid = await request(app).get('/api/deuna/transacciones/identificador-invalido');
    expect(invalid.status).toBe(404);
  });

  test('PUT /api/deuna/transacciones/:id modifica campos y valida 400 y 404', async () => {
    const updated = await request(app)
      .put(`/api/deuna/transacciones/${txCreada.id}`)
      .send({ monto: 30, comision: 0, estado: 'FALLIDA', motivo: 'Ajuste' });
    expect(updated.status).toBe(200);
    expect(updated.body.transaccion.monto).toBe(30);
    expect(updated.body.transaccion.estado).toBe('FALLIDA');

    const badMonto = await request(app)
      .put(`/api/deuna/transacciones/${txCreada.id}`)
      .send({ monto: 'no-numerico' });
    expect(badMonto.status).toBe(400);

    const badComision = await request(app)
      .put(`/api/deuna/transacciones/${txCreada.id}`)
      .send({ comision: -0.5 });
    expect(badComision.status).toBe(400);

    const emptyBody = await request(app)
      .put(`/api/deuna/transacciones/${txCreada.id}`)
      .send({});
    expect(emptyBody.status).toBe(400);

    const badParam = await request(app)
      .put('/api/deuna/transacciones/id-invalido')
      .send({ estado: 'CONFIRMADA' });
    expect(badParam.status).toBe(400);

    const missing = await request(app)
      .put('/api/deuna/transacciones/999999999')
      .send({ estado: 'CONFIRMADA' });
    expect(missing.status).toBe(404);
  });

  test('DELETE /api/deuna/transacciones/:id elimina y valida 400 y 404', async () => {
    const badParam = await request(app).delete('/api/deuna/transacciones/id-invalido');
    expect(badParam.status).toBe(400);

    const deleted = await request(app).delete(`/api/deuna/transacciones/${txCreada.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.ok).toBe(true);

    const { transacciones } = await getCollections();
    expect(await transacciones.findOne({ id: txCreada.id })).toBeNull();

    const missing = await request(app).delete(`/api/deuna/transacciones/${txCreada.id}`);
    expect(missing.status).toBe(404);
  });
});
