import { afterAll, afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('Pruebas Transversales: Flujo de Recarga con Tarjeta y Seed', () => {
  const scope = createFixtureScope('recarga');
  let clienteTitular;
  let clienteAjeno;
  let cuentaRecarga;
  let tarjetaValida;
  let tarjetaExpirada;
  let tarjetaAjena;

  beforeEach(async () => {
    clienteTitular = await scope.createCliente({ nombre: 'Carla Titular' });
    clienteAjeno = await scope.createCliente({ nombre: 'Daniel Ajeno' });

    cuentaRecarga = await scope.createCuenta({
      cliente_id: clienteTitular.id,
      banco: 'Banco Pichincha',
      saldo: 150.0,
      estado_cuenta: 'ACTIVA'
    });

    tarjetaValida = await scope.createTarjeta({
      cliente_id: clienteTitular.id,
      banco: 'Banco Pichincha',
      fecha_expiracion: '12/32'
    });

    tarjetaExpirada = await scope.createTarjeta({
      cliente_id: clienteTitular.id,
      banco: 'Banco Pichincha',
      fecha_expiracion: '01/20'
    });

    tarjetaAjena = await scope.createTarjeta({
      cliente_id: clienteAjeno.id,
      banco: 'Banco Guayaquil',
      fecha_expiracion: '10/30'
    });
  });

  afterEach(async () => {
    await scope.cleanup();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  test('recarga saldo con tarjeta vigente del titular y registra transaccion confirmada', async () => {
    const monto = 80.0;

    const response = await request(app)
      .post('/api/deuna/recarga')
      .send({
        numero_cuenta: cuentaRecarga.numero_cuenta,
        numero_tarjeta: tarjetaValida.numero_tarjeta,
        monto
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.message).toBe('Recarga realizada con éxito');

    const { cuentas, transacciones } = await getCollections();
    const cuentaDb = await cuentas.findOne({ numero_cuenta: cuentaRecarga.numero_cuenta });
    expect(cuentaDb.saldo).toBeCloseTo(150.0 + monto, 2);

    const tx = await transacciones.findOne({
      origen: `**** **** **** ${tarjetaValida.numero_tarjeta.slice(-4)}`,
      destino: cuentaRecarga.numero_cuenta,
      estado: 'CONFIRMADA'
    });
    expect(tx).toBeTruthy();
    expect(tx.quien).toBe('Carla Titular');
    expect(tx.tipo).toBe('recarga');

    const byIdRes = await request(app)
      .post('/api/deuna/recarga')
      .send({
        numero_cuenta: cuentaRecarga.numero_cuenta,
        tarjeta_id: tarjetaValida.id,
        monto: 20.0
      });
    expect(byIdRes.status).toBe(200);
    expect(byIdRes.body.transaccion.origen).toBe(`**** **** **** ${tarjetaValida.numero_tarjeta.slice(-4)}`);
  });

  test('usa Desconocido cuando el titular de la cuenta no existe en clientes', async () => {
    const cuentaHuerfana = await scope.createCuenta({
      cliente_id: 987654322,
      saldo: 50.0
    });
    const tarjetaHuerfana = await scope.createTarjeta({
      cliente_id: 987654322,
      fecha_expiracion: '12/32'
    });

    const response = await request(app)
      .post('/api/deuna/recarga')
      .send({
        numero_cuenta: cuentaHuerfana.numero_cuenta,
        numero_tarjeta: tarjetaHuerfana.numero_tarjeta,
        monto: 20.0
      });

    expect(response.status).toBe(200);
    expect(response.body.transaccion.quien).toBe('Desconocido');
  });

  test('rechaza recarga con tarjeta expirada, mantiene saldo intacto y registra transaccion fallida', async () => {
    const response = await request(app)
      .post('/api/deuna/recarga')
      .send({
        numero_cuenta: cuentaRecarga.numero_cuenta,
        numero_tarjeta: tarjetaExpirada.numero_tarjeta,
        monto: 50.0
      });

    expect(response.status).toBe(400);
    expect(response.body.ok).toBe(false);
    expect(response.body.error).toBe('Tarjeta expirada');

    const { cuentas, transacciones } = await getCollections();
    const cuentaDb = await cuentas.findOne({ numero_cuenta: cuentaRecarga.numero_cuenta });
    expect(cuentaDb.saldo).toBe(150.0);

    const txFallida = await transacciones.findOne({
      origen: `**** **** **** ${tarjetaExpirada.numero_tarjeta.slice(-4)}`,
      destino: cuentaRecarga.numero_cuenta,
      estado: 'FALLIDA'
    });
    expect(txFallida).toBeTruthy();
    expect(txFallida.motivo).toBe('Tarjeta expirada');
  });

  test('rechaza recarga por datos invalidos, cuenta inexistente o tarjeta de otro cliente', async () => {
    const invalid = await request(app)
      .post('/api/deuna/recarga')
      .send({ numero_cuenta: cuentaRecarga.numero_cuenta, monto: 0 });
    expect(invalid.status).toBe(400);

    const missingAccount = await request(app)
      .post('/api/deuna/recarga')
      .send({
        numero_cuenta: 'CTA-NO-EXISTE',
        numero_tarjeta: tarjetaValida.numero_tarjeta,
        monto: 20.0
      });
    expect(missingAccount.status).toBe(400);
    expect(missingAccount.body.error).toBe('Cuenta no encontrada');

    const foreignCard = await request(app)
      .post('/api/deuna/recarga')
      .send({
        numero_cuenta: cuentaRecarga.numero_cuenta,
        numero_tarjeta: tarjetaAjena.numero_tarjeta,
        monto: 30.0
      });
    expect(foreignCard.status).toBe(400);
    expect(foreignCard.body.error).toBe('Tarjeta no encontrada o no pertenece al cliente de la cuenta');

    const { cuentas } = await getCollections();
    const cuentaDb = await cuentas.findOne({ numero_cuenta: cuentaRecarga.numero_cuenta });
    expect(cuentaDb.saldo).toBe(150.0);
  });

  test('POST /api/deuna/seed responde 200 de forma idempotente', async () => {
    const response = await request(app).post('/api/deuna/seed');
    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Database seeded successfully');
  });
});
