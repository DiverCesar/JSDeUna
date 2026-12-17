import { afterAll, afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { getCollections } from '../../src/db/index.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('Pruebas Transversales: Concurrencia y Límites Transaccionales', () => {
  const scope = createFixtureScope('conc');
  let clienteOrigen;
  let clienteDestino;
  let cuentaOrigen;
  let cuentaDestino;
  let tarjetaValida;

  beforeEach(async () => {
    clienteOrigen = await scope.createCliente({ nombre: 'Bryan Concurrencia Origen' });
    clienteDestino = await scope.createCliente({ nombre: 'Bryan Concurrencia Destino' });

    cuentaOrigen = await scope.createCuenta({
      cliente_id: clienteOrigen.id,
      banco: 'Banco Pichincha',
      saldo: 100.0,
      estado_cuenta: 'ACTIVA'
    });

    cuentaDestino = await scope.createCuenta({
      cliente_id: clienteDestino.id,
      banco: 'Banco Pichincha',
      saldo: 50.0,
      estado_cuenta: 'ACTIVA'
    });

    tarjetaValida = await scope.createTarjeta({
      cliente_id: clienteOrigen.id,
      banco: 'Banco Pichincha',
      fecha_expiracion: '12/32'
    });
  });

  afterEach(async () => {
    await scope.cleanup();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  test('transferencias simultaneas sobre la misma cuenta no dejan saldo negativo y mantienen historial consistente', async () => {
    const montoPorTransferencia = 30.0;
    const totalPeticiones = 6; // 6 x 30 = 180 > 100 de saldo inicial

    const respuestas = await Promise.all(
      Array.from({ length: totalPeticiones }, () =>
        request(app)
          .post('/api/deuna/transferencia')
          .send({
            origen: cuentaOrigen.numero_cuenta,
            destino: cuentaDestino.numero_cuenta,
            monto: montoPorTransferencia
          })
      )
    );

    const exitosas = respuestas.filter((r) => r.status === 200 && r.body.ok === true);
    const fallidas = respuestas.filter((r) => r.status === 400 && r.body.ok === false);

    expect(exitosas.length + fallidas.length).toBe(totalPeticiones);

    const { cuentas, transacciones } = await getCollections();
    const origenDb = await cuentas.findOne({ numero_cuenta: cuentaOrigen.numero_cuenta });
    const destinoDb = await cuentas.findOne({ numero_cuenta: cuentaDestino.numero_cuenta });

    const txsConfirmadas = await transacciones
      .find({
        origen: cuentaOrigen.numero_cuenta,
        destino: cuentaDestino.numero_cuenta,
        estado: 'CONFIRMADA'
      })
      .toArray();

    expect(txsConfirmadas.length).toBe(exitosas.length);

    const totalDebitado = txsConfirmadas.reduce((acc, tx) => acc + Number(tx.monto) + Number(tx.comision || 0), 0);
    expect(origenDb.saldo).toBeCloseTo(100.0 - totalDebitado, 2);
    expect(destinoDb.saldo).toBeCloseTo(50.0 + exitosas.length * montoPorTransferencia, 2);

    // Regla crítica de negocio: el saldo nunca debe quedar negativo
    expect(origenDb.saldo).toBeGreaterThanOrEqual(0);
  });

  test('recargas y transferencias simultaneas mantienen consistencia entre saldo e historial', async () => {
    const recargas = Array.from({ length: 4 }, () =>
      request(app)
        .post('/api/deuna/recarga')
        .send({
          numero_cuenta: cuentaOrigen.numero_cuenta,
          numero_tarjeta: tarjetaValida.numero_tarjeta,
          monto: 25.0
        })
    );

    const transferencias = Array.from({ length: 4 }, () =>
      request(app)
        .post('/api/deuna/transferencia')
        .send({
          origen: cuentaOrigen.numero_cuenta,
          destino: cuentaDestino.numero_cuenta,
          monto: 20.0
        })
    );

    const respuestas = await Promise.all([...recargas, ...transferencias]);
    const respuestasRecargaOk = respuestas.slice(0, 4).filter((r) => r.status === 200);
    const respuestasTransfOk = respuestas.slice(4).filter((r) => r.status === 200);

    const { cuentas, transacciones } = await getCollections();
    const origenDb = await cuentas.findOne({ numero_cuenta: cuentaOrigen.numero_cuenta });

    const txRecargasOk = await transacciones
      .find({ destino: cuentaOrigen.numero_cuenta, tipo: 'recarga', estado: 'CONFIRMADA' })
      .toArray();
    const txTransfOk = await transacciones
      .find({ origen: cuentaOrigen.numero_cuenta, tipo: 'transferencia', estado: 'CONFIRMADA' })
      .toArray();

    expect(txRecargasOk.length).toBe(respuestasRecargaOk.length);
    expect(txTransfOk.length).toBe(respuestasTransfOk.length);

    const totalRecargado = txRecargasOk.reduce((acc, tx) => acc + Number(tx.monto), 0);
    const totalTransferido = txTransfOk.reduce((acc, tx) => acc + Number(tx.monto) + Number(tx.comision || 0), 0);

    expect(origenDb.saldo).toBeCloseTo(100.0 + totalRecargado - totalTransferido, 2);
    expect(origenDb.saldo).toBeGreaterThanOrEqual(0);
  });

  test('rechaza limites invalidos de monto (0 y negativo) sin modificar saldos', async () => {
    const [rZero, rNeg, tZero, tNeg] = await Promise.all([
      request(app).post('/api/deuna/recarga').send({
        numero_cuenta: cuentaOrigen.numero_cuenta,
        numero_tarjeta: tarjetaValida.numero_tarjeta,
        monto: 0
      }),
      request(app).post('/api/deuna/recarga').send({
        numero_cuenta: cuentaOrigen.numero_cuenta,
        numero_tarjeta: tarjetaValida.numero_tarjeta,
        monto: -15
      }),
      request(app).post('/api/deuna/transferencia').send({
        origen: cuentaOrigen.numero_cuenta,
        destino: cuentaDestino.numero_cuenta,
        monto: 0
      }),
      request(app).post('/api/deuna/transferencia').send({
        origen: cuentaOrigen.numero_cuenta,
        destino: cuentaDestino.numero_cuenta,
        monto: -50
      })
    ]);

    expect(rZero.status).toBe(400);
    expect(rNeg.status).toBe(400);
    expect(tZero.status).toBe(400);
    expect(tNeg.status).toBe(400);

    const { cuentas } = await getCollections();
    const origenDb = await cuentas.findOne({ numero_cuenta: cuentaOrigen.numero_cuenta });
    expect(origenDb.saldo).toBe(100.0);
  });
});