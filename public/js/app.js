import { api } from './api.js';
import {
  closeModal,
  formatCurrency,
  hideToast,
  openModal,
  renderAccountCards,
  renderAccountSelectOptions,
  renderCardSelectOptions,
  renderClientesTable,
  renderClientSelectOptions,
  renderCuentasTable,
  renderPagination,
  renderRecentActivity,
  renderTarjetasTable,
  renderTransaccionesTable,
  requestConfirmation,
  setButtonLoading,
  showToast,
  updateCardValidationUI
} from './ui.js';

const TABS = ['operar', 'clientes', 'cuentas', 'tarjetas', 'transacciones'];

const state = {
  activeTab: 'operar',
  cuentas: [],
  transacciones: [],
  clientes: [],
  todosClientes: [],
  clientePage: 1,
  clienteTotalPages: 1,
  totalClientes: 0,
  tarjetas: [],
  todasTarjetas: [],
  tarjetaPage: 1,
  tarjetaTotalPages: 1,
  totalTarjetas: 0,
  editingClienteId: null,
  editingCuentaId: null,
  editingTarjetaId: null,
  editingTxId: null,
  txFilterTipo: 'todos',
  txFilterEstado: 'todos'
};

function getClientNameMap() {
  const map = new Map();
  for (const c of state.todosClientes) {
    map.set(Number(c.id), c.nombre);
  }
  for (const c of state.clientes) {
    if (!map.has(Number(c.id))) {
      map.set(Number(c.id), c.nombre);
    }
  }
  return map;
}

function setActiveTab(tabName) {
  if (!TABS.includes(tabName)) return;
  state.activeTab = tabName;

  for (const tab of TABS) {
    const btn = document.querySelector(`[data-testid="tab-${tab}"]`);
    const panel = document.querySelector(`[data-testid="panel-${tab}"]`);
    const isActive = tab === tabName;
    if (btn) {
      btn.setAttribute('aria-selected', String(isActive));
      btn.classList.toggle('nav-tab-active', isActive);
    }
    if (panel) {
      panel.classList.toggle('hidden', !isActive);
    }
  }
}

function updateOriginSaldoIndicator() {
  const originSelect = document.getElementById('transfer-origen');
  const indicator = document.getElementById('transfer-origen-saldo');
  if (!originSelect || !indicator) return;

  const selected = state.cuentas.find((c) => c.numero_cuenta === originSelect.value);
  indicator.textContent = selected ? `Saldo disponible: ${formatCurrency(selected.saldo)}` : '';
  renderAccountCards(document.getElementById('saldos-resumen'), state.cuentas, originSelect.value);
}

function renderFilteredTransacciones() {
  const filtered = state.transacciones.filter((tx) => {
    const matchTipo = state.txFilterTipo === 'todos' || tx.tipo === state.txFilterTipo;
    const matchEstado = state.txFilterEstado === 'todos' || tx.estado === state.txFilterEstado;
    return matchTipo && matchEstado;
  });

  renderTransaccionesTable(document.getElementById('tbody-transacciones'), filtered);
  const badge = document.getElementById('transacciones-total');
  if (badge) badge.textContent = `${filtered.length} de ${state.transacciones.length}`;
}

async function loadCatalogs() {
  const [allClientes, allTarjetas] = await Promise.all([
    api.listAllClientes(),
    api.listAllTarjetas()
  ]);

  state.todosClientes = Array.isArray(allClientes) ? allClientes : [];
  state.todasTarjetas = Array.isArray(allTarjetas) ? allTarjetas : [];

  renderClientSelectOptions(document.getElementById('cuenta-cliente'), state.todosClientes);
  renderClientSelectOptions(document.getElementById('tarjeta-cliente'), state.todosClientes);
  renderCardSelectOptions(document.getElementById('recarga-tarjeta'), state.todasTarjetas);
}

async function loadClientes(page = state.clientePage) {
  const res = await api.listClientes(page, 6);
  state.clientes = res.clientes || res.data || [];
  state.totalClientes = typeof res.total === 'number' ? res.total : state.clientes.length;
  state.clienteTotalPages = typeof res.totalPages === 'number' ? res.totalPages : 1;
  state.clientePage = typeof res.currentPage === 'number' ? res.currentPage : page;

  const badge = document.getElementById('clientes-total');
  if (badge) badge.textContent = `${state.totalClientes} Registrados`;

  renderClientesTable(document.getElementById('tbody-clientes'), state.clientes);
  renderPagination(
    document.getElementById('clientes-pagination'),
    {
      currentPage: state.clientePage,
      totalPages: state.clienteTotalPages,
      total: state.totalClientes,
      limit: 6
    },
    'clientes'
  );
}

async function loadTarjetas(page = state.tarjetaPage) {
  const res = await api.listTarjetas(page, 6);
  state.tarjetas = res.tarjetas || res.data || [];
  state.totalTarjetas = typeof res.total === 'number' ? res.total : state.tarjetas.length;
  state.tarjetaTotalPages = typeof res.totalPages === 'number' ? res.totalPages : 1;
  state.tarjetaPage = typeof res.currentPage === 'number' ? res.currentPage : page;

  const badge = document.getElementById('tarjetas-total');
  if (badge) badge.textContent = `${state.totalTarjetas} Registradas`;

  renderTarjetasTable(document.getElementById('tbody-tarjetas'), state.tarjetas, getClientNameMap());
  renderPagination(
    document.getElementById('tarjetas-pagination'),
    {
      currentPage: state.tarjetaPage,
      totalPages: state.tarjetaTotalPages,
      total: state.totalTarjetas,
      limit: 6
    },
    'tarjetas'
  );
}

async function loadCuentasAndTransacciones() {
  const [cuentas, transacciones] = await Promise.all([
    api.listCuentas(),
    api.listTransacciones()
  ]);

  state.cuentas = Array.isArray(cuentas) ? cuentas : [];
  state.transacciones = Array.isArray(transacciones) ? transacciones : [];

  const transferSelect = document.getElementById('transfer-origen');
  const recargaSelect = document.getElementById('recarga-cuenta');
  const prevTransferOrigin = transferSelect?.value || '';
  const prevRecargaAccount = recargaSelect?.value || '';

  renderAccountSelectOptions(transferSelect, state.cuentas, prevTransferOrigin);
  renderAccountSelectOptions(recargaSelect, state.cuentas, prevRecargaAccount);
  updateOriginSaldoIndicator();
  renderRecentActivity(document.getElementById('actividad-reciente'), state.transacciones);

  const cuentasBadge = document.getElementById('cuentas-total');
  if (cuentasBadge) cuentasBadge.textContent = `${state.cuentas.length} Registradas`;
  renderCuentasTable(document.getElementById('tbody-cuentas'), state.cuentas, getClientNameMap());
  renderFilteredTransacciones();
}

async function refreshAll() {
  await loadCatalogs();
  await Promise.all([
    loadCuentasAndTransacciones(),
    loadClientes(state.clientePage),
    loadTarjetas(state.tarjetaPage)
  ]);
}

function openClienteModal(cliente = null) {
  const form = document.getElementById('form-cliente');
  const title = document.getElementById('modal-cliente-title');
  const submitBtn = document.getElementById('btn-submit-cliente');

  form.reset();
  if (cliente) {
    state.editingClienteId = cliente.id;
    title.textContent = `Editar Cliente #${cliente.id}`;
    submitBtn.textContent = 'Guardar Cambios';
    document.getElementById('cliente-nombre').value = cliente.nombre || '';
    document.getElementById('cliente-email').value = cliente.email || '';
    document.getElementById('cliente-telefono').value = cliente.telefono || '';
  } else {
    state.editingClienteId = null;
    title.textContent = 'Nuevo Cliente';
    submitBtn.textContent = 'Registrar Cliente';
  }
  openModal('modal-cliente');
}

function openCuentaModal(cuenta = null) {
  const form = document.getElementById('form-cuenta');
  const title = document.getElementById('modal-cuenta-title');
  const submitBtn = document.getElementById('btn-submit-cuenta');

  form.reset();
  renderClientSelectOptions(document.getElementById('cuenta-cliente'), state.todosClientes, cuenta ? cuenta.cliente_id : '');

  if (cuenta) {
    state.editingCuentaId = cuenta.id;
    title.textContent = `Editar Cuenta #${cuenta.id}`;
    submitBtn.textContent = 'Guardar Cambios';
    document.getElementById('cuenta-numero').value = cuenta.numero_cuenta || '';
    document.getElementById('cuenta-alias').value = cuenta.alias || '';
    document.getElementById('cuenta-banco').value = cuenta.banco || 'Banco Pichincha';
    document.getElementById('cuenta-saldo').value = cuenta.saldo ?? 0;
    document.getElementById('cuenta-estado').value = cuenta.estado_cuenta || 'ACTIVA';
  } else {
    state.editingCuentaId = null;
    title.textContent = 'Nueva Cuenta';
    submitBtn.textContent = 'Registrar Cuenta';
    document.getElementById('cuenta-banco').value = 'Banco Pichincha';
    document.getElementById('cuenta-saldo').value = '0';
    document.getElementById('cuenta-estado').value = 'ACTIVA';
  }
  openModal('modal-cuenta');
}

function openTarjetaModal(tarjeta = null) {
  const form = document.getElementById('form-tarjeta');
  const title = document.getElementById('modal-tarjeta-title');
  const submitBtn = document.getElementById('btn-submit-tarjeta');
  const numInput = document.getElementById('tarjeta-numero');
  const expInput = document.getElementById('tarjeta-expiracion');

  form.reset();
  renderClientSelectOptions(document.getElementById('tarjeta-cliente'), state.todosClientes, tarjeta ? tarjeta.cliente_id : '');

  if (tarjeta) {
    state.editingTarjetaId = tarjeta.id;
    title.textContent = `Editar Tarjeta #${tarjeta.id}`;
    submitBtn.textContent = 'Guardar Cambios';
    document.getElementById('tarjeta-banco').value = tarjeta.banco || '';
    numInput.value = '';
    numInput.required = false;
    numInput.placeholder = `${tarjeta.numero_tarjeta || '**** **** **** ****'} (opcional)`;
    expInput.value = tarjeta.fecha_expiracion || '';
  } else {
    state.editingTarjetaId = null;
    title.textContent = 'Nueva Tarjeta';
    submitBtn.textContent = 'Registrar Tarjeta';
    numInput.required = true;
    numInput.placeholder = '4111222233334444';
  }

  updateCardValidationUI(
    numInput,
    document.getElementById('tarjeta-numero-feedback'),
    expInput,
    document.getElementById('tarjeta-expiracion-feedback'),
    Boolean(tarjeta)
  );
  openModal('modal-tarjeta');
}

function openTxModal(tx = null) {
  const form = document.getElementById('form-transaccion');
  const title = document.getElementById('modal-tx-title');
  const submitBtn = document.getElementById('btn-submit-tx');

  form.reset();
  if (tx) {
    state.editingTxId = tx._id || tx.id;
    title.textContent = 'Editar Transacción';
    submitBtn.textContent = 'Guardar Cambios';
    document.getElementById('tx-quien').value = tx.quien || '';
    document.getElementById('tx-origen').value = tx.origen || '';
    document.getElementById('tx-destino').value = tx.destino || '';
    document.getElementById('tx-monto').value = tx.monto ?? '';
    document.getElementById('tx-comision').value = tx.comision ?? 0;
    document.getElementById('tx-tipo').value = tx.tipo || 'transferencia';
    document.getElementById('tx-estado').value = tx.estado || 'CONFIRMADA';
  } else {
    state.editingTxId = null;
    title.textContent = 'Registrar Transacción';
    submitBtn.textContent = 'Guardar Transacción';
    document.getElementById('tx-comision').value = '0';
    document.getElementById('tx-tipo').value = 'transferencia';
    document.getElementById('tx-estado').value = 'CONFIRMADA';
  }
  openModal('modal-transaccion');
}

function bindEvents() {
  for (const tab of TABS) {
    const btn = document.querySelector(`[data-testid="tab-${tab}"]`);
    if (btn) {
      btn.addEventListener('click', () => setActiveTab(tab));
    }
  }

  document.getElementById('toast-close')?.addEventListener('click', hideToast);

  document.getElementById('btn-seed')?.addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    setButtonLoading(btn, true, 'Poblando...');
    try {
      const res = await api.seed();
      state.clientePage = 1;
      state.tarjetaPage = 1;
      await refreshAll();
      showToast(res.message || 'Base de datos poblada correctamente.', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });

  document.getElementById('transfer-origen')?.addEventListener('change', updateOriginSaldoIndicator);

  document.getElementById('form-transferencia')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitBtn = document.getElementById('btn-submit-transferencia');
    const origen = document.getElementById('transfer-origen').value;
    const destino = document.getElementById('transfer-destino').value.trim();
    const monto = Number.parseFloat(document.getElementById('transfer-monto').value);

    setButtonLoading(submitBtn, true, 'Transfiriendo...');
    try {
      const res = await api.createTransferencia({ origen, destino, monto });
      document.getElementById('transfer-destino').value = '';
      document.getElementById('transfer-monto').value = '';
      await loadCuentasAndTransacciones();
      showToast(res.message || 'Transferencia realizada con éxito', 'success');
    } catch (error) {
      await loadCuentasAndTransacciones();
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  document.getElementById('form-recarga')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitBtn = document.getElementById('btn-submit-recarga');
    const numeroCuenta = document.getElementById('recarga-cuenta').value;
    const tarjetaId = Number(document.getElementById('recarga-tarjeta').value);
    const monto = Number.parseFloat(document.getElementById('recarga-monto').value);

    setButtonLoading(submitBtn, true, 'Recargando...');
    try {
      const res = await api.createRecarga({
        numero_cuenta: numeroCuenta,
        tarjeta_id: tarjetaId,
        monto
      });
      document.getElementById('recarga-monto').value = '';
      await loadCuentasAndTransacciones();
      showToast(res.message || 'Recarga realizada con éxito', 'success');
    } catch (error) {
      await loadCuentasAndTransacciones();
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  document.getElementById('btn-nuevo-cliente')?.addEventListener('click', () => openClienteModal());
  document.getElementById('btn-nueva-cuenta')?.addEventListener('click', () => openCuentaModal());
  document.getElementById('btn-nueva-tarjeta')?.addEventListener('click', () => openTarjetaModal());
  document.getElementById('btn-nueva-transaccion')?.addEventListener('click', () => openTxModal());

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  const tarjetaNumeroInput = document.getElementById('tarjeta-numero');
  const tarjetaExpInput = document.getElementById('tarjeta-expiracion');
  const onCardInput = () => {
    updateCardValidationUI(
      tarjetaNumeroInput,
      document.getElementById('tarjeta-numero-feedback'),
      tarjetaExpInput,
      document.getElementById('tarjeta-expiracion-feedback'),
      state.editingTarjetaId !== null
    );
  };
  tarjetaNumeroInput?.addEventListener('input', onCardInput);
  tarjetaExpInput?.addEventListener('input', onCardInput);

  document.getElementById('form-cliente')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitBtn = document.getElementById('btn-submit-cliente');
    const payload = {
      nombre: document.getElementById('cliente-nombre').value.trim(),
      email: document.getElementById('cliente-email').value.trim(),
      telefono: document.getElementById('cliente-telefono').value.trim()
    };

    setButtonLoading(submitBtn, true, 'Guardando...');
    try {
      const isEdit = state.editingClienteId !== null;
      const res = isEdit
        ? await api.updateCliente(state.editingClienteId, payload)
        : await api.createCliente(payload);

      closeModal('modal-cliente');
      const targetPage = isEdit
        ? state.clientePage
        : Math.max(1, Math.ceil((state.totalClientes + 1) / 6));
      await loadCatalogs();
      await loadClientes(targetPage);
      showToast(res.message || 'Cliente guardado exitosamente', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  document.getElementById('form-cuenta')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitBtn = document.getElementById('btn-submit-cuenta');
    const payload = {
      cliente_id: Number(document.getElementById('cuenta-cliente').value || 1),
      numero_cuenta: document.getElementById('cuenta-numero').value.trim(),
      alias: document.getElementById('cuenta-alias').value.trim(),
      banco: document.getElementById('cuenta-banco').value.trim(),
      saldo: Number.parseFloat(document.getElementById('cuenta-saldo').value || '0'),
      estado_cuenta: document.getElementById('cuenta-estado').value
    };

    setButtonLoading(submitBtn, true, 'Guardando...');
    try {
      const res = state.editingCuentaId !== null
        ? await api.updateCuenta(state.editingCuentaId, payload)
        : await api.createCuenta(payload);

      closeModal('modal-cuenta');
      await loadCuentasAndTransacciones();
      showToast(res.message || 'Cuenta guardada exitosamente', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  document.getElementById('form-tarjeta')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const isEdit = state.editingTarjetaId !== null;
    const isValid = updateCardValidationUI(
      tarjetaNumeroInput,
      document.getElementById('tarjeta-numero-feedback'),
      tarjetaExpInput,
      document.getElementById('tarjeta-expiracion-feedback'),
      isEdit
    );
    if (!isValid) {
      showToast('Revisa el número de tarjeta (16 dígitos) y la fecha MM/AA.', 'error');
      return;
    }

    const submitBtn = document.getElementById('btn-submit-tarjeta');
    const rawNumero = tarjetaNumeroInput.value.trim();
    const payload = {
      cliente_id: Number(document.getElementById('tarjeta-cliente').value),
      banco: document.getElementById('tarjeta-banco').value.trim(),
      fecha_expiracion: tarjetaExpInput.value.trim()
    };
    if (!isEdit || rawNumero !== '') {
      payload.numero_tarjeta = rawNumero;
    }

    setButtonLoading(submitBtn, true, 'Guardando...');
    try {
      const res = isEdit
        ? await api.updateTarjeta(state.editingTarjetaId, payload)
        : await api.createTarjeta(payload);

      closeModal('modal-tarjeta');
      const targetPage = isEdit
        ? state.tarjetaPage
        : Math.max(1, Math.ceil((state.totalTarjetas + 1) / 6));
      await loadCatalogs();
      await loadTarjetas(targetPage);
      showToast(res.message || 'Tarjeta guardada exitosamente', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  document.getElementById('form-transaccion')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitBtn = document.getElementById('btn-submit-tx');
    const payload = {
      quien: document.getElementById('tx-quien').value.trim(),
      origen: document.getElementById('tx-origen').value.trim(),
      destino: document.getElementById('tx-destino').value.trim(),
      monto: Number.parseFloat(document.getElementById('tx-monto').value),
      comision: Number.parseFloat(document.getElementById('tx-comision').value || '0'),
      tipo: document.getElementById('tx-tipo').value,
      estado: document.getElementById('tx-estado').value
    };

    setButtonLoading(submitBtn, true, 'Guardando...');
    try {
      const res = state.editingTxId !== null
        ? await api.updateTransaccion(state.editingTxId, payload)
        : await api.createTransaccion(payload);

      closeModal('modal-transaccion');
      await loadCuentasAndTransacciones();
      showToast(res.message || 'Transacción guardada exitosamente', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitBtn, false);
    }
  });

  document.getElementById('filter-tx-tipo')?.addEventListener('change', (event) => {
    state.txFilterTipo = event.target.value;
    renderFilteredTransacciones();
  });

  document.getElementById('filter-tx-estado')?.addEventListener('change', (event) => {
    state.txFilterEstado = event.target.value;
    renderFilteredTransacciones();
  });

  document.getElementById('clientes-pagination')?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    const nextPage = Number(btn.dataset.page);
    if (nextPage >= 1 && nextPage <= state.clienteTotalPages && nextPage !== state.clientePage) {
      loadClientes(nextPage).catch((err) => showToast(err.message, 'error'));
    }
  });

  document.getElementById('tarjetas-pagination')?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    const nextPage = Number(btn.dataset.page);
    if (nextPage >= 1 && nextPage <= state.tarjetaTotalPages && nextPage !== state.tarjetaPage) {
      loadTarjetas(nextPage).catch((err) => showToast(err.message, 'error'));
    }
  });

  document.getElementById('tbody-clientes')?.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);

    if (btn.dataset.action === 'edit-cliente') {
      const cliente = state.clientes.find((c) => Number(c.id) === id);
      if (cliente) openClienteModal(cliente);
      return;
    }

    if (btn.dataset.action === 'delete-cliente') {
      const confirmed = await requestConfirmation({
        title: 'Eliminar cliente',
        message: `¿Confirmas eliminar al cliente #${id}? Esta acción no se puede deshacer.`,
        confirmLabel: 'Eliminar cliente'
      });
      if (!confirmed) return;

      try {
        const res = await api.deleteCliente(id);
        const nextPage = state.clientes.length === 1 && state.clientePage > 1
          ? state.clientePage - 1
          : state.clientePage;
        await loadCatalogs();
        await loadClientes(nextPage);
        showToast(res.message || 'Cliente eliminado exitosamente', 'success');
      } catch (error) {
        showToast(error.message, 'error');
      }
    }
  });

  document.getElementById('tbody-cuentas')?.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);

    if (btn.dataset.action === 'edit-cuenta') {
      const cuenta = state.cuentas.find((c) => Number(c.id) === id);
      if (cuenta) openCuentaModal(cuenta);
      return;
    }

    if (btn.dataset.action === 'delete-cuenta') {
      const confirmed = await requestConfirmation({
        title: 'Eliminar cuenta',
        message: `¿Confirmas eliminar la cuenta #${id}?`,
        confirmLabel: 'Eliminar cuenta'
      });
      if (!confirmed) return;

      try {
        const res = await api.deleteCuenta(id);
        await loadCuentasAndTransacciones();
        showToast(res.message || 'Cuenta eliminada exitosamente', 'success');
      } catch (error) {
        showToast(error.message, 'error');
      }
    }
  });

  document.getElementById('tbody-tarjetas')?.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);

    if (btn.dataset.action === 'edit-tarjeta') {
      const tarjeta = state.tarjetas.find((t) => Number(t.id) === id);
      if (tarjeta) openTarjetaModal(tarjeta);
      return;
    }

    if (btn.dataset.action === 'delete-tarjeta') {
      const confirmed = await requestConfirmation({
        title: 'Eliminar tarjeta',
        message: `¿Confirmas eliminar la tarjeta #${id}?`,
        confirmLabel: 'Eliminar tarjeta'
      });
      if (!confirmed) return;

      try {
        const res = await api.deleteTarjeta(id);
        const nextPage = state.tarjetas.length === 1 && state.tarjetaPage > 1
          ? state.tarjetaPage - 1
          : state.tarjetaPage;
        await loadCatalogs();
        await loadTarjetas(nextPage);
        showToast(res.message || 'Tarjeta eliminada exitosamente', 'success');
      } catch (error) {
        showToast(error.message, 'error');
      }
    }
  });

  document.getElementById('tbody-transacciones')?.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const rowId = btn.dataset.id;

    if (btn.dataset.action === 'edit-tx') {
      const tx = state.transacciones.find((t) => String(t._id || t.id) === rowId);
      if (tx) openTxModal(tx);
      return;
    }

    if (btn.dataset.action === 'delete-tx') {
      const confirmed = await requestConfirmation({
        title: 'Eliminar transacción',
        message: '¿Confirmas eliminar este registro del historial de transacciones?',
        confirmLabel: 'Eliminar transacción'
      });
      if (!confirmed) return;

      try {
        const res = await api.deleteTransaccion(rowId);
        await loadCuentasAndTransacciones();
        showToast(res.message || 'Transacción eliminada exitosamente', 'success');
      } catch (error) {
        showToast(error.message, 'error');
      }
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  setActiveTab('operar');
  bindEvents();
  try {
    await refreshAll();
  } catch (error) {
    showToast(error.message || 'No se pudieron cargar los datos iniciales.', 'error');
  }
});
