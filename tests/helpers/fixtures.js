import crypto from 'node:crypto';
import { ObjectId } from 'mongodb';
import { closeDatabase, getCollections } from '../../src/db/index.js';

function sanitizePrefix(prefix) {
  return String(prefix || 'suite')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12) || 'suite';
}

export function createFixtureScope(prefix = 'suite') {
  const tag = sanitizePrefix(prefix);
  const runHex = crypto.randomBytes(3).toString('hex');
  const idBase = 100000 + crypto.randomInt(1, 700000) * 100;
  const phoneBase = crypto.randomInt(10000000, 89999999);
  const cardBase = crypto.randomInt(100000000, 899999999);

  let seq = 0;

  const tracked = {
    clienteIds: new Set(),
    clienteEmails: new Set(),
    clienteTelefonos: new Set(),
    cuentaIds: new Set(),
    cuentaNumeros: new Set(),
    cuentaAliases: new Set(),
    tarjetaIds: new Set(),
    tarjetaNumeros: new Set(),
    transaccionIds: new Set(),
    transaccionObjectIds: new Set()
  };

  function nextSeq() {
    seq += 1;
    return seq;
  }

  function nextId() {
    return idBase + nextSeq();
  }

  function nextEmail(label = 'cliente') {
    return `${tag}.${label}.${runHex}.${nextSeq()}@deuna.test`;
  }

  function nextPhone() {
    return `09${String((phoneBase + nextSeq()) % 100000000).padStart(8, '0')}`;
  }

  function nextAccountNumber() {
    return `TEST-${tag.toUpperCase()}-${runHex}-${nextSeq()}`;
  }

  function nextAlias(label = 'cta') {
    return `${tag}_${label}_${runHex}_${nextSeq()}`;
  }

  function nextCardNumber() {
    return `9${String(cardBase).padStart(9, '0')}${String(nextSeq()).padStart(6, '0')}`;
  }

  function trackCliente(cliente = {}) {
    if (cliente.id !== undefined) tracked.clienteIds.add(Number(cliente.id));
    if (cliente.email) tracked.clienteEmails.add(String(cliente.email).toLowerCase());
    if (cliente.telefono) tracked.clienteTelefonos.add(String(cliente.telefono));
  }

  function trackCuenta(cuenta = {}) {
    if (cuenta.id !== undefined) tracked.cuentaIds.add(Number(cuenta.id));
    if (cuenta.numero_cuenta) tracked.cuentaNumeros.add(String(cuenta.numero_cuenta));
    if (cuenta.alias) tracked.cuentaAliases.add(String(cuenta.alias));
  }

  function trackTarjeta(tarjeta = {}) {
    if (tarjeta.id !== undefined) tracked.tarjetaIds.add(Number(tarjeta.id));
    if (tarjeta.numero_tarjeta) tracked.tarjetaNumeros.add(String(tarjeta.numero_tarjeta));
  }

  function trackTransaccion(transaccion = {}) {
    if (transaccion.id !== undefined) tracked.transaccionIds.add(Number(transaccion.id));
    if (transaccion._id && ObjectId.isValid(String(transaccion._id))) {
      tracked.transaccionObjectIds.add(String(transaccion._id));
    }
  }

  function buildCliente(overrides = {}) {
    const id = overrides.id ?? nextId();
    const cliente = {
      id,
      nombre: `Cliente ${tag} ${id}`,
      email: nextEmail('cli'),
      telefono: nextPhone(),
      ...overrides
    };
    trackCliente(cliente);
    return cliente;
  }

  async function createCliente(overrides = {}) {
    const { clientes } = await getCollections();
    const doc = buildCliente(overrides);
    const result = await clientes.insertOne(doc);
    return { ...doc, _id: String(result.insertedId) };
  }

  async function createClientes(count, overridesFn = () => ({})) {
    const { clientes } = await getCollections();
    const docs = Array.from({ length: count }, (_, index) => buildCliente(overridesFn(index)));
    const result = await clientes.insertMany(docs);
    return docs.map((doc, index) => ({
      ...doc,
      _id: String(result.insertedIds[index])
    }));
  }

  function buildCuenta(overrides = {}) {
    const id = overrides.id ?? nextId();
    const cuenta = {
      id,
      cliente_id: 1,
      numero_cuenta: nextAccountNumber(),
      alias: nextAlias(),
      banco: 'Banco Pichincha',
      saldo: 250.0,
      estado_cuenta: 'ACTIVA',
      ...overrides
    };
    trackCuenta(cuenta);
    return cuenta;
  }

  async function createCuenta(overrides = {}) {
    const { cuentas } = await getCollections();
    const doc = buildCuenta(overrides);
    const result = await cuentas.insertOne(doc);
    return { ...doc, _id: String(result.insertedId) };
  }

  function buildTarjeta(overrides = {}) {
    const id = overrides.id ?? nextId();
    const tarjeta = {
      id,
      cliente_id: 1,
      numero_tarjeta: nextCardNumber(),
      banco: 'Banco Pichincha',
      fecha_expiracion: '12/32',
      ...overrides
    };
    trackTarjeta(tarjeta);
    return tarjeta;
  }

  async function createTarjeta(overrides = {}) {
    const { tarjetas } = await getCollections();
    const doc = buildTarjeta(overrides);
    const result = await tarjetas.insertOne(doc);
    return { ...doc, _id: String(result.insertedId) };
  }

  async function createTarjetas(count, overridesFn = () => ({})) {
    const { tarjetas } = await getCollections();
    const docs = Array.from({ length: count }, (_, index) => buildTarjeta(overridesFn(index)));
    const result = await tarjetas.insertMany(docs);
    return docs.map((doc, index) => ({
      ...doc,
      _id: String(result.insertedIds[index])
    }));
  }

  function buildTransaccion(overrides = {}) {
    const id = overrides.id ?? nextId();
    const transaccion = {
      id,
      quien: `Titular ${tag}`,
      origen: nextAccountNumber(),
      destino: nextAccountNumber(),
      monto: 25,
      comision: 0.4,
      cuando: new Date().toISOString(),
      desde_donde: '127.0.0.1',
      estado: 'CONFIRMADA',
      tipo: 'transferencia',
      ...overrides
    };
    trackTransaccion(transaccion);
    return transaccion;
  }

  async function createTransaccion(overrides = {}) {
    const { transacciones } = await getCollections();
    const doc = buildTransaccion(overrides);
    const result = await transacciones.insertOne(doc);
    const created = { ...doc, _id: String(result.insertedId) };
    trackTransaccion(created);
    return created;
  }

  async function cleanup() {
    const { clientes, cuentas, tarjetas, transacciones } = await getCollections();

    const transaccionFilters = [];
    if (tracked.transaccionIds.size > 0) {
      transaccionFilters.push({ id: { $in: [...tracked.transaccionIds] } });
    }
    if (tracked.transaccionObjectIds.size > 0) {
      transaccionFilters.push({
        _id: { $in: [...tracked.transaccionObjectIds].map((id) => new ObjectId(id)) }
      });
    }
    const refs = [...tracked.cuentaNumeros, ...tracked.cuentaAliases, ...tracked.tarjetaNumeros];
    if (refs.length > 0) {
      transaccionFilters.push({ origen: { $in: refs } });
      transaccionFilters.push({ destino: { $in: refs } });
    }
    if (transaccionFilters.length > 0) {
      await transacciones.deleteMany({ $or: transaccionFilters });
    }

    const tarjetaFilters = [];
    if (tracked.tarjetaIds.size > 0) tarjetaFilters.push({ id: { $in: [...tracked.tarjetaIds] } });
    if (tracked.tarjetaNumeros.size > 0) {
      tarjetaFilters.push({ numero_tarjeta: { $in: [...tracked.tarjetaNumeros] } });
    }
    if (tracked.clienteIds.size > 0) {
      tarjetaFilters.push({ cliente_id: { $in: [...tracked.clienteIds] } });
    }
    if (tarjetaFilters.length > 0) {
      await tarjetas.deleteMany({ $or: tarjetaFilters });
    }

    const cuentaFilters = [];
    if (tracked.cuentaIds.size > 0) cuentaFilters.push({ id: { $in: [...tracked.cuentaIds] } });
    if (tracked.cuentaNumeros.size > 0) {
      cuentaFilters.push({ numero_cuenta: { $in: [...tracked.cuentaNumeros] } });
    }
    if (tracked.clienteIds.size > 0) {
      cuentaFilters.push({ cliente_id: { $in: [...tracked.clienteIds] } });
    }
    if (cuentaFilters.length > 0) {
      await cuentas.deleteMany({ $or: cuentaFilters });
    }

    const clienteFilters = [];
    if (tracked.clienteIds.size > 0) clienteFilters.push({ id: { $in: [...tracked.clienteIds] } });
    if (tracked.clienteEmails.size > 0) {
      clienteFilters.push({ email: { $in: [...tracked.clienteEmails] } });
    }
    if (tracked.clienteTelefonos.size > 0) {
      clienteFilters.push({ telefono: { $in: [...tracked.clienteTelefonos] } });
    }
    if (clienteFilters.length > 0) {
      await clientes.deleteMany({ $or: clienteFilters });
    }

    for (const set of Object.values(tracked)) {
      set.clear();
    }
  }

  return {
    nextId,
    nextEmail,
    nextPhone,
    nextAccountNumber,
    nextAlias,
    nextCardNumber,
    trackCliente,
    trackCuenta,
    trackTarjeta,
    trackTransaccion,
    buildCliente,
    createCliente,
    createClientes,
    buildCuenta,
    createCuenta,
    buildTarjeta,
    createTarjeta,
    createTarjetas,
    buildTransaccion,
    createTransaccion,
    cleanup
  };
}

export async function closeTestDatabase() {
  await closeDatabase();
}
