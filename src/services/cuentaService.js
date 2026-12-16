import { ObjectId } from 'mongodb';
import { getCollections } from '../db/index.js';
import { serializeDocument } from '../lib/logic.js';

async function findCuentaByParam(cuentas, param) {
  if (param === null || param === undefined) return null;
  const value = String(param).trim();
  if (!value) return null;

  let cuenta = await cuentas.findOne({ numero_cuenta: value });
  if (!cuenta && !Number.isNaN(Number(value))) {
    cuenta = await cuentas.findOne({ id: Number(value) });
  }
  if (!cuenta && ObjectId.isValid(value) && value.length === 24) {
    cuenta = await cuentas.findOne({ _id: new ObjectId(value) });
  }
  return cuenta;
}

export async function listAllCuentas() {
  const { cuentas } = await getCollections();
  const data = await cuentas.find({}).toArray();
  return data.map(serializeDocument);
}

export async function getCuenta(param) {
  const { cuentas } = await getCollections();
  const cuenta = await findCuentaByParam(cuentas, param);
  return serializeDocument(cuenta);
}

export async function createCuenta(payload = {}) {
  const numeroCuenta = payload.numero_cuenta !== undefined && payload.numero_cuenta !== null
    ? String(payload.numero_cuenta).trim()
    : '';
  const alias = payload.alias !== undefined && payload.alias !== null
    ? String(payload.alias).trim()
    : '';

  if (!numeroCuenta || !alias) {
    return {
      ok: false,
      status: 400,
      error: 'Faltan campos requeridos: numero_cuenta, alias'
    };
  }

  const saldo = payload.saldo !== undefined ? Number(payload.saldo) : 0;
  if (!Number.isFinite(saldo) || saldo < 0) {
    return { ok: false, status: 400, error: 'El saldo debe ser un número mayor o igual a cero' };
  }

  const clienteId = payload.cliente_id !== undefined ? Number(payload.cliente_id) : 1;
  if (!Number.isFinite(clienteId) || clienteId <= 0) {
    return { ok: false, status: 400, error: 'El cliente_id debe ser un identificador numérico válido' };
  }

  const { cuentas } = await getCollections();

  const existeNumero = await cuentas.findOne({ numero_cuenta: numeroCuenta });
  if (existeNumero) {
    return { ok: false, status: 409, error: 'Ya existe una cuenta registrada con ese número de cuenta' };
  }

  let newId = payload.id;
  if (newId === undefined || newId === null || newId === '') {
    const last = await cuentas.find({}).sort({ id: -1 }).limit(1).toArray();
    newId = last.length > 0 && typeof last[0].id === 'number' ? last[0].id + 1 : 1;
  } else {
    newId = Number(newId);
    if (!Number.isFinite(newId) || newId <= 0) {
      return { ok: false, status: 400, error: 'El ID de cuenta no es válido' };
    }
    if (await cuentas.findOne({ id: newId })) {
      return { ok: false, status: 409, error: `Ya existe una cuenta con el ID ${newId}` };
    }
  }

  const nuevaCuenta = {
    id: newId,
    cliente_id: clienteId,
    numero_cuenta: numeroCuenta,
    alias,
    saldo,
    estado_cuenta: String(payload.estado_cuenta || 'ACTIVA'),
    ...(payload.banco !== undefined ? { banco: String(payload.banco).trim() } : {})
  };

  const result = await cuentas.insertOne(nuevaCuenta);

  return {
    ok: true,
    status: 201,
    message: 'Cuenta creada exitosamente',
    cuenta: serializeDocument({ ...nuevaCuenta, _id: result.insertedId })
  };
}

export async function updateCuenta(param, payload = {}) {
  const { cuentas } = await getCollections();
  const existing = await findCuentaByParam(cuentas, param);
  if (!existing) {
    return { ok: false, status: 404, error: 'Cuenta no encontrada' };
  }

  const updateFields = {};
  if (payload.alias !== undefined) {
    const alias = String(payload.alias).trim();
    if (!alias) {
      return { ok: false, status: 400, error: 'El alias no puede estar vacío' };
    }
    updateFields.alias = alias;
  }

  if (payload.saldo !== undefined) {
    const saldo = Number(payload.saldo);
    if (!Number.isFinite(saldo) || saldo < 0) {
      return { ok: false, status: 400, error: 'El saldo debe ser un número mayor o igual a cero' };
    }
    updateFields.saldo = saldo;
  }

  if (payload.estado_cuenta !== undefined) {
    const estado = String(payload.estado_cuenta).trim();
    if (!estado) {
      return { ok: false, status: 400, error: 'El estado de cuenta no es válido' };
    }
    updateFields.estado_cuenta = estado;
  }

  if (payload.banco !== undefined) {
    updateFields.banco = String(payload.banco).trim();
  }

  if (Object.keys(updateFields).length === 0) {
    return { ok: false, status: 400, error: 'No se enviaron campos válidos para actualizar' };
  }

  const updated = await cuentas.findOneAndUpdate(
    { _id: existing._id },
    { $set: updateFields },
    { returnDocument: 'after' }
  );

  return {
    ok: true,
    status: 200,
    message: 'Cuenta actualizada exitosamente',
    cuenta: serializeDocument(updated)
  };
}

export async function deleteCuenta(param) {
  const { cuentas } = await getCollections();
  const existing = await findCuentaByParam(cuentas, param);
  if (!existing) {
    return { ok: false, status: 404, error: 'Cuenta no encontrada' };
  }

  await cuentas.deleteOne({ _id: existing._id });
  return {
    ok: true,
    status: 200,
    message: 'Cuenta eliminada exitosamente'
  };
}
