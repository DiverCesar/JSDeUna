import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('CRUD Clientes - Rutas y servicio de clientes', () => {
  const scope = createFixtureScope('clientes');
  let seededClientes;
  let clienteConCuenta;
  let clienteConTarjeta;
  let clienteCreado;

  beforeAll(async () => {
    seededClientes = await scope.createClientes(10);

    clienteConCuenta = await scope.createCliente({ nombre: 'Cliente Con Cuenta' });
    await scope.createCuenta({ cliente_id: clienteConCuenta.id });

    clienteConTarjeta = await scope.createCliente({ nombre: 'Cliente Con Tarjeta' });
    await scope.createTarjeta({ cliente_id: clienteConTarjeta.id });
  });

  afterAll(async () => {
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('POST /api/deuna/clientes crea cliente valido con id explicito y auto-incremental', async () => {
    const payload = scope.buildCliente({ nombre: 'Cliente HTTP Prueba' });
    const res = await request(app).post('/api/deuna/clientes').send(payload);

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.cliente._id).toBeTruthy();
    expect(res.body.cliente.email).toBe(payload.email);
    clienteCreado = res.body.cliente;

    const { clientes } = await getCollections();
    const enDb = await clientes.findOne({ id: payload.id });
    expect(enDb).toBeTruthy();

    const autoPayload = {
      nombre: 'Cliente Auto ID',
      email: scope.nextEmail('auto'),
      telefono: scope.nextPhone()
    };
    const autoRes = await request(app).post('/api/deuna/clientes').send(autoPayload);
    expect(autoRes.status).toBe(201);
    expect(autoRes.body.cliente.id).toBeGreaterThan(0);
    scope.trackCliente(autoRes.body.cliente);
  });

  test('POST /api/deuna/clientes rechaza 400 por formato y 409 por duplicados', async () => {
    const invalido = await request(app).post('/api/deuna/clientes').send({
      nombre: 'A',
      email: 'correo-invalido',
      telefono: '123'
    });
    expect(invalido.status).toBe(400);
    expect(invalido.body.ok).toBe(false);

    const dupEmail = await request(app).post('/api/deuna/clientes').send({
      nombre: 'Otro Cliente',
      email: clienteCreado.email,
      telefono: scope.nextPhone()
    });
    expect(dupEmail.status).toBe(409);

    const dupTel = await request(app).post('/api/deuna/clientes').send({
      nombre: 'Otro Cliente',
      email: scope.nextEmail('duptel'),
      telefono: clienteCreado.telefono
    });
    expect(dupTel.status).toBe(409);

    const dupId = await request(app).post('/api/deuna/clientes').send({
      id: clienteCreado.id,
      nombre: 'Otro Cliente',
      email: scope.nextEmail('dupid'),
      telefono: scope.nextPhone()
    });
    expect(dupId.status).toBe(409);
  });

  test('GET /api/deuna/clientes soporta paginacion, all=true y valida parametros', async () => {
    const allRes = await request(app).get('/api/deuna/clientes?all=true');
    expect(allRes.status).toBe(200);
    expect(Array.isArray(allRes.body)).toBe(true);
    expect(allRes.body.length).toBeGreaterThanOrEqual(10);

    const p1 = await request(app).get('/api/deuna/clientes?page=1&limit=6');
    expect(p1.status).toBe(200);
    expect(p1.body.currentPage).toBe(1);
    expect(p1.body.limit).toBe(6);
    expect(p1.body.clientes).toHaveLength(6);
    expect(p1.body.totalPages).toBe(Math.ceil(p1.body.total / 6));

    const p2 = await request(app).get('/api/deuna/clientes?page=2&limit=6');
    expect(p2.status).toBe(200);
    const idsP1 = new Set(p1.body.clientes.map((c) => c.id));
    expect(p2.body.clientes.some((c) => idsP1.has(c.id))).toBe(false);

    const badPage = await request(app).get('/api/deuna/clientes?page=0');
    expect(badPage.status).toBe(400);

    const badLimit = await request(app).get('/api/deuna/clientes?limit=150');
    expect(badLimit.status).toBe(400);
  });

  test('GET /api/deuna/clientes/:id consulta por id, _id, email y retorna 404 si no existe', async () => {
    const byId = await request(app).get(`/api/deuna/clientes/${clienteCreado.id}`);
    expect(byId.status).toBe(200);
    expect(byId.body.email).toBe(clienteCreado.email);

    const byObjectId = await request(app).get(`/api/deuna/clientes/${clienteCreado._id}`);
    expect(byObjectId.status).toBe(200);
    expect(byObjectId.body.id).toBe(clienteCreado.id);

    const byEmail = await request(app).get(`/api/deuna/clientes/${clienteCreado.email}`);
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.id).toBe(clienteCreado.id);

    const missing = await request(app).get('/api/deuna/clientes/999999999');
    expect(missing.status).toBe(404);
  });

  test('PUT /api/deuna/clientes/:id actualiza campos y valida 400, 404 y 409', async () => {
    const nuevoTelefono = scope.nextPhone();
    scope.trackCliente({ telefono: nuevoTelefono });

    const okRes = await request(app)
      .put(`/api/deuna/clientes/${clienteCreado.id}`)
      .send({
        nombre: 'Cliente Actualizado',
        email: clienteCreado.email,
        telefono: nuevoTelefono
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.cliente.nombre).toBe('Cliente Actualizado');
    expect(okRes.body.cliente.telefono).toBe(nuevoTelefono);

    const dupEmail = await request(app)
      .put(`/api/deuna/clientes/${clienteCreado.id}`)
      .send({ email: seededClientes[0].email });
    expect(dupEmail.status).toBe(409);

    const dupTel = await request(app)
      .put(`/api/deuna/clientes/${clienteCreado.id}`)
      .send({ telefono: seededClientes[0].telefono });
    expect(dupTel.status).toBe(409);

    const invalidData = await request(app)
      .put(`/api/deuna/clientes/${clienteCreado.id}`)
      .send({ telefono: '12345' });
    expect(invalidData.status).toBe(400);

    const emptyUpdate = await request(app)
      .put(`/api/deuna/clientes/${clienteCreado.id}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);

    const missing = await request(app)
      .put('/api/deuna/clientes/999999999')
      .send({ nombre: 'Inexistente' });
    expect(missing.status).toBe(404);
  });

  test('DELETE /api/deuna/clientes/:id protege integridad referencial y elimina clientes libres', async () => {
    const blockedByAccount = await request(app).delete(`/api/deuna/clientes/${clienteConCuenta.id}`);
    expect(blockedByAccount.status).toBe(409);
    expect(blockedByAccount.body.error).toMatch(/cuenta\(s\).*tarjeta\(s\)/);

    const blockedByCard = await request(app).delete(`/api/deuna/clientes/${clienteConTarjeta.id}`);
    expect(blockedByCard.status).toBe(409);

    const deleted = await request(app).delete(`/api/deuna/clientes/${clienteCreado.id}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.ok).toBe(true);

    const deletedAgain = await request(app).delete(`/api/deuna/clientes/${clienteCreado.id}`);
    expect(deletedAgain.status).toBe(404);
  });
});
