import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('CRUD Cuentas - Rutas y servicio de cuentas', () => {
  const scope = createFixtureScope('cuentas');
  let titular;
  let cuentaCreada;

  beforeAll(async () => {
    titular = await scope.createCliente({ nombre: 'Titular Cuentas' });
  });

  afterAll(async () => {
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('POST /api/deuna/cuentas crea cuenta con id explicito y auto-incremental', async () => {
    const payload = scope.buildCuenta({
      cliente_id: titular.id,
      saldo: 500.0,
      banco: 'Banco Pichincha'
    });

    const res = await request(app).post('/api/deuna/cuentas').send(payload);
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.cuenta._id).toBeTruthy();
    expect(res.body.cuenta.numero_cuenta).toBe(payload.numero_cuenta);
    expect(Number(res.body.cuenta.saldo)).toBe(500.0);
    cuentaCreada = res.body.cuenta;

    const { cuentas } = await getCollections();
    const enDb = await cuentas.findOne({ numero_cuenta: payload.numero_cuenta });
    expect(enDb).not.toBeNull();

    const autoCuenta = {
      cliente_id: titular.id,
      numero_cuenta: scope.nextAccountNumber(),
      alias: scope.nextAlias('auto')
    };
    const autoRes = await request(app).post('/api/deuna/cuentas').send(autoCuenta);
    expect(autoRes.status).toBe(201);
    expect(autoRes.body.cuenta.saldo).toBe(0);
    scope.trackCuenta(autoRes.body.cuenta);
  });

  test('POST /api/deuna/cuentas rechaza 400 por validacion y 409 por duplicados', async () => {
    const sinNumero = await request(app).post('/api/deuna/cuentas').send({
      cliente_id: titular.id,
      alias: 'sin_numero'
    });
    expect(sinNumero.status).toBe(400);

    const saldoNegativo = await request(app).post('/api/deuna/cuentas').send({
      numero_cuenta: scope.nextAccountNumber(),
      alias: 'negativa',
      saldo: -10
    });
    expect(saldoNegativo.status).toBe(400);

    const clienteInvalido = await request(app).post('/api/deuna/cuentas').send({
      cliente_id: 0,
      numero_cuenta: scope.nextAccountNumber(),
      alias: 'cli_invalido'
    });
    expect(clienteInvalido.status).toBe(400);

    const idInvalido = await request(app).post('/api/deuna/cuentas').send({
      id: -5,
      numero_cuenta: scope.nextAccountNumber(),
      alias: 'id_invalido'
    });
    expect(idInvalido.status).toBe(400);

    const dupNumero = await request(app).post('/api/deuna/cuentas').send({
      numero_cuenta: cuentaCreada.numero_cuenta,
      alias: 'duplicada'
    });
    expect(dupNumero.status).toBe(409);

    const dupId = await request(app).post('/api/deuna/cuentas').send({
      id: cuentaCreada.id,
      numero_cuenta: scope.nextAccountNumber(),
      alias: 'duplicada_id'
    });
    expect(dupId.status).toBe(409);
  });

  test('GET /api/deuna/cuentas lista y consulta por numero, id, _id o retorna 404', async () => {
    const listRes = await request(app).get('/api/deuna/cuentas');
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    expect(listRes.body.some((c) => c.numero_cuenta === cuentaCreada.numero_cuenta)).toBe(true);

    const byNumero = await request(app).get(`/api/deuna/cuentas/${cuentaCreada.numero_cuenta}`);
    expect(byNumero.status).toBe(200);
    expect(byNumero.body.alias).toBe(cuentaCreada.alias);

    const byId = await request(app).get(`/api/deuna/cuentas/${cuentaCreada.id}`);
    expect(byId.status).toBe(200);
    expect(byId.body.numero_cuenta).toBe(cuentaCreada.numero_cuenta);

    const byObjectId = await request(app).get(`/api/deuna/cuentas/${cuentaCreada._id}`);
    expect(byObjectId.status).toBe(200);
    expect(byObjectId.body.id).toBe(cuentaCreada.id);

    const missing = await request(app).get('/api/deuna/cuentas/CTA-NO-EXISTE-000');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('Cuenta no encontrada');
  });

  test('PUT /api/deuna/cuentas/:id actualiza por numero o id y valida 400 y 404', async () => {
    const updated = await request(app)
      .put(`/api/deuna/cuentas/${cuentaCreada.numero_cuenta}`)
      .send({
        alias: 'alias_actualizado',
        saldo: 750.5,
        estado_cuenta: 'BLOQUEADA',
        banco: 'Produbanco'
      });
    expect(updated.status).toBe(200);
    expect(updated.body.cuenta.alias).toBe('alias_actualizado');
    expect(updated.body.cuenta.saldo).toBe(750.5);
    expect(updated.body.cuenta.estado_cuenta).toBe('BLOQUEADA');
    expect(updated.body.cuenta.banco).toBe('Produbanco');

    const byNumericId = await request(app)
      .put(`/api/deuna/cuentas/${cuentaCreada.id}`)
      .send({ estado_cuenta: 'ACTIVA' });
    expect(byNumericId.status).toBe(200);
    expect(byNumericId.body.cuenta.estado_cuenta).toBe('ACTIVA');

    const emptyAlias = await request(app)
      .put(`/api/deuna/cuentas/${cuentaCreada.id}`)
      .send({ alias: '   ' });
    expect(emptyAlias.status).toBe(400);

    const badSaldo = await request(app)
      .put(`/api/deuna/cuentas/${cuentaCreada.id}`)
      .send({ saldo: -1 });
    expect(badSaldo.status).toBe(400);

    const emptyEstado = await request(app)
      .put(`/api/deuna/cuentas/${cuentaCreada.id}`)
      .send({ estado_cuenta: '' });
    expect(emptyEstado.status).toBe(400);

    const emptyPayload = await request(app)
      .put(`/api/deuna/cuentas/${cuentaCreada.id}`)
      .send({});
    expect(emptyPayload.status).toBe(400);

    const missing = await request(app)
      .put('/api/deuna/cuentas/999999999')
      .send({ alias: 'nuevo' });
    expect(missing.status).toBe(404);
  });

  test('DELETE /api/deuna/cuentas/:id elimina cuenta y devuelve 404 si no existe', async () => {
    const delRes = await request(app).delete(`/api/deuna/cuentas/${cuentaCreada.numero_cuenta}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.ok).toBe(true);
    expect(delRes.body.message).toBe('Cuenta eliminada exitosamente');

    const delAgain = await request(app).delete(`/api/deuna/cuentas/${cuentaCreada.numero_cuenta}`);
    expect(delAgain.status).toBe(404);
  });
});
