const ENDPOINTS = {
  seed: '/api/deuna/seed',
  cuentas: '/api/deuna/cuentas',
  tarjetas: '/api/deuna/tarjetas',
  transacciones: '/api/deuna/transacciones',
  transferencia: '/api/deuna/transferencia',
  recarga: '/api/deuna/recarga',
  clientes: '/api/deuna/clientes'
};

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || (data && data.ok === false)) {
    const message = data?.error || data?.message || `Error HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  seed() {
    return request(ENDPOINTS.seed, { method: 'POST' });
  },

  listCuentas() {
    return request(ENDPOINTS.cuentas);
  },

  createCuenta(payload) {
    return request(ENDPOINTS.cuentas, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateCuenta(id, payload) {
    return request(`${ENDPOINTS.cuentas}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  deleteCuenta(id) {
    return request(`${ENDPOINTS.cuentas}/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  listClientes(page = 1, limit = 6) {
    return request(`${ENDPOINTS.clientes}?page=${page}&limit=${limit}`);
  },

  listAllClientes() {
    return request(`${ENDPOINTS.clientes}?all=true`);
  },

  createCliente(payload) {
    return request(ENDPOINTS.clientes, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateCliente(id, payload) {
    return request(`${ENDPOINTS.clientes}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  deleteCliente(id) {
    return request(`${ENDPOINTS.clientes}/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  listTarjetas(page = 1, limit = 6) {
    return request(`${ENDPOINTS.tarjetas}?page=${page}&limit=${limit}`);
  },

  listAllTarjetas() {
    return request(`${ENDPOINTS.tarjetas}?all=true`);
  },

  createTarjeta(payload) {
    return request(ENDPOINTS.tarjetas, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateTarjeta(id, payload) {
    return request(`${ENDPOINTS.tarjetas}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  deleteTarjeta(id) {
    return request(`${ENDPOINTS.tarjetas}/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  listTransacciones() {
    return request(ENDPOINTS.transacciones);
  },

  createTransaccion(payload) {
    return request(ENDPOINTS.transacciones, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateTransaccion(id, payload) {
    return request(`${ENDPOINTS.transacciones}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  deleteTransaccion(id) {
    return request(`${ENDPOINTS.transacciones}/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  createTransferencia(payload) {
    return request(ENDPOINTS.transferencia, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  createRecarga(payload) {
    return request(ENDPOINTS.recarga, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }
};
