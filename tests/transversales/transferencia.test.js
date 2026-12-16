import { afterAll, afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('Pruebas Transversales: Flujo de Transferencia de Dinero', () => {
  const scope = createFixtureScope('transfer');
  let clienteOrigen;
  let clienteDestino;
  let cuentaOrigen;
  let cuentaDestinoOtroBanco;
  let cuentaDestinoMismoBanco;
  let cuentaBloqueada;

  beforeEach(async () => {
    clienteOrigen = await scope.createCliente({ nombre: 'Ana Prueba Origen' });
    clienteDestino = await scope.createCliente({ nombre: 'Beto Prueba Destino' });

    cuentaOrigen = await scope.createCuenta({
      cliente_id: clienteOrigen.id,
      banco: 'Banco Pichincha',
      saldo: 300.0,
      estado_cuenta: 'ACTIVA'
    });

    cuentaDestinoOtroBanco = await scope.createCuenta({
      cliente_id: clienteDestino.id,
      banco: 'Banco Guayaquil',
      saldo: 100.0,
      estado_cuenta: 'ACTIVA'
    });

    cuentaDestinoMismoBanco = await scope.createCuenta({
      cliente_id: clienteDestino.id,
      banco: 'Banco Pichincha',
      saldo: 100.0,
      estado_cuenta: 'ACTIVA'
    });

    cuentaBloqueada = await scope.createCuenta({
      cliente_id: clienteOrigen.id,
      banco: 'Banco Pichincha',
      saldo: 500.0,
      estado_cuenta: 'BLOQUEADA'
    });
  });

  afterEach(async () => {
    await scope.cleanup();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  test('transfiere entre bancos distintos cobrando comision de 0.40 y registra transaccion confirmada', async () => {
    const monto = 50.0;
    const comisionEsperada = 0.4;

    const response = await request(app)
      .post('/api/deuna/transferencia')
      .send({
        origen: cuentaOrigen.numero_cuenta,
        destino: cuentaDestinoOtroBanco.numero_cuenta,
        monto
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.message).toBe('Transferencia realizada con éxito');
    expect(response.body.transaccion.comision).toBe(comisionEsperada);

    const { cuentas, transacciones } = await getCollections();
    const origenDb = await cuentas.findOne({ numero_cuenta: cuentaOrigen.numero_cuenta });
    expect(origenDb.saldo).toBeCloseTo(300.0 - (monto + comisionEsperada), 2);

    const destinoDb = await cuentas.findOne({ numero_cuenta: cuentaDestinoOtroBanco.numero_cuenta });
    expect(destinoDb.saldo).toBeCloseTo(100.0 + monto, 2);

    const tx = await transacciones.findOne({
      origen: cuentaOrigen.numero_cuenta,
      destino: cuentaDestinoOtroBanco.numero_cuenta,
      estado: 'CONFIRMADA'
    });
    expect(tx).toBeTruthy();
    expect(tx.quien).toBe('Ana Prueba Origen');
    expect(tx.comision).toBe(comisionEsperada);
  });

  test('transfiere usando alias en el mismo banco sin comision', async () => {
    const response = await request(app)
      .post('/api/deuna/transferencia')
      .send({
        origen: cuentaOrigen.alias,
        destino: cuentaDestinoMismoBanco.alias,
        monto: 40.0
      });

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.transaccion.comision).toBe(0);

    const { cuentas } = await getCollections();
    const origenDb = await cuentas.findOne({ numero_cuenta: cuentaOrigen.numero_cuenta });
    expect(origenDb.saldo).toBeCloseTo(260.0, 2);
  });

  test('usa Desconocido cuando el cliente de la cuenta origen no existe', async () => {
    const cuentaSinCliente = await scope.createCuenta({
      cliente_id: 987654321,
      banco: 'Banco Pichincha',
      saldo: 100.0,
      estado_cuenta: 'ACTIVA'
    });

    const response = await request(app)
      .post('/api/deuna/transferencia')
      .send({
        origen: cuentaSinCliente.numero_cuenta,
        destino: cuentaDestinoMismoBanco.numero_cuenta,
        monto: 10.0
      });

    expect(response.status).toBe(200);
    expect(response.body.transaccion.quien).toBe('Desconocido');
  });

  test('rechaza por saldo insuficiente considerando comision y registra transaccion fallida', async () => {
    const response = await request(app)
      .post('/api/deuna/transferencia')
      .send({
        origen: cuentaOrigen.numero_cuenta,
        destino: cuentaDestinoOtroBanco.numero_cuenta,
        monto: 300.0
      });

    expect(response.status).toBe(400);
    expect(response.body.ok).toBe(false);
    expect(response.body.error).toMatch(/Saldo insuficiente/i);

    const { cuentas, transacciones } = await getCollections();
    const origenDb = await cuentas.findOne({ numero_cuenta: cuentaOrigen.numero_cuenta });
    expect(origenDb.saldo).toBe(300.0);

    const txFallida = await transacciones.findOne({
      origen: cuentaOrigen.numero_cuenta,
      destino: cuentaDestinoOtroBanco.numero_cuenta,
      estado: 'FALLIDA'
    });
    expect(txFallida).toBeTruthy();
    expect(txFallida.motivo).toBe('Saldo insuficiente');
  });

  test('rechaza transferencia por datos incompletos, cuenta inexistente o cuenta bloqueada', async () => {
    const badPayload = await request(app)
      .post('/api/deuna/transferencia')
      .send({ origen: cuentaOrigen.numero_cuenta, monto: -5 });
    expect(badPayload.status).toBe(400);

    const missingOrigin = await request(app)
      .post('/api/deuna/transferencia')
      .send({ origen: 'CTA-NO-EXISTE', destino: cuentaDestinoOtroBanco.numero_cuenta, monto: 10 });
    expect(missingOrigin.status).toBe(400);
    expect(missingOrigin.body.error).toBe('Cuenta origen no encontrada');

    const blocked = await request(app)
      .post('/api/deuna/transferencia')
      .send({ origen: cuentaBloqueada.numero_cuenta, destino: cuentaDestinoOtroBanco.numero_cuenta, monto: 20 });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe('La cuenta origen está bloqueada');

    const missingDest = await request(app)
      .post('/api/deuna/transferencia')
      .send({ origen: cuentaOrigen.numero_cuenta, destino: 'CTA-DEST-NO-EXISTE', monto: 20 });
    expect(missingDest.status).toBe(400);
    expect(missingDest.body.error).toBe('Cuenta destino no encontrada');
  });
});
