import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('CRUD Tarjetas - Rutas y servicio de tarjetas', () => {
  const scope = createFixtureScope('tarjetas');
  let titular;
  let otroTitular;
  let seededTarjetas;
  let tarjetaCreada;
  let numeroTarjetaCreada;

  beforeAll(async () => {
    titular = await scope.createCliente({ nombre: 'Titular Tarjetas' });
    otroTitular = await scope.createCliente({ nombre: 'Segundo Titular' });
    seededTarjetas = await scope.createTarjetas(10, () => ({ cliente_id: titular.id }));
  });

  afterAll(async () => {
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('POST /api/deuna/tarjetas crea tarjeta con id explicito y auto-incremental', async () => {
    const payload = scope.buildTarjeta({
      cliente_id: titular.id,
      banco: 'Banco Pichincha',
      fecha_expiracion: '11/32'
    });

    const res = await request(app).post('/api/deuna/tarjetas').send(payload);
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.tarjeta._id).toBeTruthy();
    expect(res.body.tarjeta.numero_tarjeta).toBe(`**** **** **** ${payload.numero_tarjeta.slice(-4)}`);
    expect(res.body.tarjeta.numero_tarjeta).not.toBe(payload.numero_tarjeta);
    tarjetaCreada = res.body.tarjeta;
    numeroTarjetaCreada = payload.numero_tarjeta;

    const { tarjetas } = await getCollections();
    const enDb = await tarjetas.findOne({ id: payload.id });
    expect(enDb).toBeTruthy();

    const autoCard = {
      cliente_id: titular.id,
      numero_tarjeta: scope.nextCardNumber(),
      banco: 'Produbanco',
      fecha_expiracion: '09/31'
    };
    const autoRes = await request(app).post('/api/deuna/tarjetas').send(autoCard);
    expect(autoRes.status).toBe(201);
    expect(autoRes.body.tarjeta.id).toBeGreaterThan(0);
    scope.trackTarjeta(autoRes.body.tarjeta);
  });

  test('POST /api/deuna/tarjetas rechaza 400 por formato o cliente inexistente y 409 por duplicados', async () => {
    const badFormat = await request(app).post('/api/deuna/tarjetas').send({
      cliente_id: titular.id,
      numero_tarjeta: '1234',
      banco: 'A',
      fecha_expiracion: '15/28'
    });
    expect(badFormat.status).toBe(400);

    const missingClient = await request(app).post('/api/deuna/tarjetas').send({
      cliente_id: 999999999,
      numero_tarjeta: scope.nextCardNumber(),
      banco: 'Banco Guayaquil',
      fecha_expiracion: '08/30'
    });
    expect(missingClient.status).toBe(400);

    const dupNum = await request(app).post('/api/deuna/tarjetas').send({
      cliente_id: titular.id,
      numero_tarjeta: numeroTarjetaCreada,
      banco: 'Banco Guayaquil',
      fecha_expiracion: '05/31'
    });
    expect(dupNum.status).toBe(409);

    const dupId = await request(app).post('/api/deuna/tarjetas').send({
      id: tarjetaCreada.id,
      cliente_id: titular.id,
      numero_tarjeta: scope.nextCardNumber(),
      banco: 'Banco Guayaquil',
      fecha_expiracion: '05/31'
    });
    expect(dupId.status).toBe(409);
  });

  test('GET /api/deuna/tarjetas soporta paginacion, all=true y valida parametros', async () => {
    const allRes = await request(app).get('/api/deuna/tarjetas?all=true');
    expect(allRes.status).toBe(200);
    expect(Array.isArray(allRes.body)).toBe(true);
    expect(allRes.body.some((t) => t.id === tarjetaCreada.id)).toBe(true);

    const p1 = await request(app).get('/api/deuna/tarjetas?page=1&limit=6');
    expect(p1.status).toBe(200);
    expect(p1.body.currentPage).toBe(1);
    expect(p1.body.tarjetas).toHaveLength(6);
    expect(p1.body.totalPages).toBe(Math.ceil(p1.body.total / 6));

    const p2 = await request(app).get('/api/deuna/tarjetas?page=2&limit=6');
    expect(p2.status).toBe(200);
    const idsP1 = new Set(p1.body.tarjetas.map((t) => t.id));
    expect(p2.body.tarjetas.some((t) => idsP1.has(t.id))).toBe(false);

    const badPage = await request(app).get('/api/deuna/tarjetas?page=-1');
    expect(badPage.status).toBe(400);

    const badLimit = await request(app).get('/api/deuna/tarjetas?limit=0');
    expect(badLimit.status).toBe(400);
  });

  test('GET /api/deuna/tarjetas/:id consulta por id, _id, numero y devuelve 404', async () => {
    const byId = await request(app).get(`/api/deuna/tarjetas/${tarjetaCreada.id}`);
    expect(byId.status).toBe(200);
    expect(byId.body.numero_tarjeta).toBe(`**** **** **** ${numeroTarjetaCreada.slice(-4)}`);

    const byObjectId = await request(app).get(`/api/deuna/tarjetas/${tarjetaCreada._id}`);
    expect(byObjectId.status).toBe(200);
    expect(byObjectId.body.id).toBe(tarjetaCreada.id);

    const byNumero = await request(app).get(`/api/deuna/tarjetas/${numeroTarjetaCreada}`);
    expect(byNumero.status).toBe(200);
    expect(byNumero.body.id).toBe(tarjetaCreada.id);
    expect(byNumero.body.numero_tarjeta).toBe(`**** **** **** ${numeroTarjetaCreada.slice(-4)}`);

    const missing = await request(app).get('/api/deuna/tarjetas/999999999');
    expect(missing.status).toBe(404);
  });

  test('PUT /api/deuna/tarjetas/:id actualiza y valida 400, 404 y 409', async () => {
    const nuevoNumero = scope.nextCardNumber();
    scope.trackTarjeta({ numero_tarjeta: nuevoNumero });

    const okRes = await request(app)
      .put(`/api/deuna/tarjetas/${tarjetaCreada.id}`)
      .send({
        cliente_id: otroTitular.id,
        numero_tarjeta: nuevoNumero,
        banco: 'Banco Internacional',
        fecha_expiracion: '12/35'
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.tarjeta.cliente_id).toBe(otroTitular.id);
    expect(okRes.body.tarjeta.numero_tarjeta).toBe(`**** **** **** ${nuevoNumero.slice(-4)}`);
    expect(okRes.body.tarjeta.banco).toBe('Banco Internacional');

    const sameNum = await request(app)
      .put(`/api/deuna/tarjetas/${tarjetaCreada.id}`)
      .send({ numero_tarjeta: nuevoNumero });
    expect(sameNum.status).toBe(200);

    const dupNum = await request(app)
      .put(`/api/deuna/tarjetas/${tarjetaCreada.id}`)
      .send({ numero_tarjeta: seededTarjetas[0].numero_tarjeta });
    expect(dupNum.status).toBe(409);

    const badClient = await request(app)
      .put(`/api/deuna/tarjetas/${tarjetaCreada.id}`)
      .send({ cliente_id: 999999999 });
    expect(badClient.status).toBe(400);

    const badExpiration = await request(app)
      .put(`/api/deuna/tarjetas/${tarjetaCreada.id}`)
      .send({ fecha_expiracion: '99/99' });
    expect(badExpiration.status).toBe(400);

    const emptyUpdate = await request(app)
      .put(`/api/deuna/tarjetas/${tarjetaCreada.id}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);

    const missing = await request(app)
      .put('/api/deuna/tarjetas/999999999')
      .send({ banco: 'Produbanco' });
    expect(missing.status).toBe(404);
  });

  test('DELETE /api/deuna/tarjetas/:id elimina y devuelve 404 si ya no existe', async () => {
    const delRes = await request(app).delete(`/api/deuna/tarjetas/${tarjetaCreada.id}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.ok).toBe(true);

    const delAgain = await request(app).delete(`/api/deuna/tarjetas/${tarjetaCreada.id}`);
    expect(delAgain.status).toBe(404);
  });
});
