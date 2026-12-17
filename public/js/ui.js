const CARD_NUMBER_REGEX = /^\d{16}$/;
const EXPIRATION_REGEX = /^(0[1-9]|1[0-2])\/\d{2}$/;

let toastTimer = null;

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatCurrency(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

export function maskCardNumber(number) {
  if (!number) return '**** **** **** ****';
  const clean = String(number).replace(/\s+/g, '');
  return `**** **** **** ${clean.slice(-4)}`;
}

export function formatDate(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return date.toLocaleString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function showToast(message, type = 'success') {
  const toastEl = document.getElementById('toast');
  const titleEl = document.getElementById('toast-title');
  const messageEl = document.getElementById('toast-message');
  if (!toastEl || !titleEl || !messageEl) return;

  const isError = type === 'error';
  toastEl.dataset.toastType = type;
  toastEl.classList.remove('hidden', 'border-emerald-500', 'border-red-500');
  toastEl.classList.add(isError ? 'border-red-500' : 'border-emerald-500');

  titleEl.textContent = isError ? 'Operación rechazada' : 'Operación exitosa';
  titleEl.className = `text-sm font-bold ${isError ? 'text-red-700' : 'text-emerald-700'}`;
  messageEl.textContent = message;

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 5000);
}

export function hideToast() {
  const toastEl = document.getElementById('toast');
  if (toastEl) toastEl.classList.add('hidden');
  if (toastTimer) clearTimeout(toastTimer);
}

export function setButtonLoading(button, isLoading, loadingText = 'Procesando...') {
  if (!button) return;
  if (isLoading) {
    if (!button.dataset.originalHtml) {
      button.dataset.originalHtml = button.innerHTML;
    }
    button.disabled = true;
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
    }
  }
}

export function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('hidden');
}

export function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('hidden');
}

export function requestConfirmation({ title, message, confirmLabel = 'Eliminar' }) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-title');
    const messageEl = document.getElementById('confirm-message');
    const acceptBtn = document.getElementById('confirm-accept');
    const cancelBtn = document.getElementById('confirm-cancel');

    titleEl.textContent = title;
    messageEl.textContent = message;
    acceptBtn.textContent = confirmLabel;
    modal.classList.remove('hidden');

    function cleanup(result) {
      modal.classList.add('hidden');
      acceptBtn.removeEventListener('click', onAccept);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(result);
    }

    function onAccept() {
      cleanup(true);
    }

    function onCancel() {
      cleanup(false);
    }

    acceptBtn.addEventListener('click', onAccept);
    cancelBtn.addEventListener('click', onCancel);
  });
}

export function renderAccountCards(container, cuentas, prioritizedAccountNumber = '') {
  if (!container) return;
  if (!cuentas.length) {
    container.innerHTML = '<p class="text-sm text-slate-500 italic">No hay cuentas disponibles. Usa "Poblar Datos (Seed)" para comenzar.</p>';
    return;
  }

  const ordered = [...cuentas];
  if (prioritizedAccountNumber) {
    const idx = ordered.findIndex((c) => c.numero_cuenta === prioritizedAccountNumber);
    if (idx > 0) {
      const [selected] = ordered.splice(idx, 1);
      ordered.unshift(selected);
    }
  }

  const visible = ordered.slice(0, 4);
  container.innerHTML = visible.map((cuenta) => {
    const isBlocked = cuenta.estado_cuenta === 'BLOQUEADA';
    const badgeClass = isBlocked
      ? 'bg-red-100 text-red-700'
      : 'bg-emerald-100 text-emerald-700';

    return `
      <div class="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col justify-between gap-2" data-testid="cuenta-card-${escapeHtml(cuenta.numero_cuenta)}">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-slate-500 truncate">${escapeHtml(cuenta.banco || 'Cuenta Deuna')}</span>
          <span class="text-xs font-bold px-2 py-0.5 rounded-full ${badgeClass}">${escapeHtml(cuenta.estado_cuenta || 'ACTIVA')}</span>
        </div>
        <div class="text-2xl font-extrabold text-slate-800" data-testid="cuenta-saldo-${escapeHtml(cuenta.numero_cuenta)}">${formatCurrency(cuenta.saldo)}</div>
        <div class="flex items-center justify-between text-xs text-slate-500">
          <span class="font-mono truncate">${escapeHtml(cuenta.numero_cuenta)}</span>
          <span class="font-medium text-purple-700 truncate">@${escapeHtml(cuenta.alias)}</span>
        </div>
      </div>
    `;
  }).join('');
}

export function renderRecentActivity(container, transacciones) {
  if (!container) return;
  const recent = transacciones.slice(0, 6);
  if (!recent.length) {
    container.innerHTML = '<p class="text-sm text-slate-500 italic py-4 text-center">Sin movimientos registrados aún.</p>';
    return;
  }

  container.innerHTML = recent.map((tx) => {
    const isFailed = tx.estado === 'FALLIDA';
    const badgeClass = isFailed
      ? 'bg-red-100 text-red-700'
      : 'bg-emerald-100 text-emerald-700';
    return `
      <div class="flex items-center justify-between gap-3 py-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(tx.quien)} · <span class="uppercase text-xs text-purple-700">${escapeHtml(tx.tipo)}</span></p>
          <p class="text-xs text-slate-500 truncate">${escapeHtml(tx.origen)} -> ${escapeHtml(tx.destino)}${tx.motivo ? ` (${escapeHtml(tx.motivo)})` : ''}</p>
        </div>
        <div class="text-right shrink-0">
          <p class="text-sm font-bold text-slate-800">${formatCurrency(tx.monto)}</p>
          <span class="text-xs font-semibold px-2 py-0.5 rounded-full ${badgeClass}">${escapeHtml(tx.estado)}</span>
        </div>
      </div>
    `;
  }).join('');
}

export function renderAccountSelectOptions(selectEl, cuentas, selectedValue = '') {
  if (!selectEl) return;
  const current = selectedValue || selectEl.value;
  const options = [
    '<option value="" disabled>Seleccione una cuenta</option>',
    ...cuentas.map((c) => {
      const label = `${c.numero_cuenta} (${c.alias}) · ${formatCurrency(c.saldo)} [${c.estado_cuenta || 'ACTIVA'}]`;
      return `<option value="${escapeHtml(c.numero_cuenta)}">${escapeHtml(label)}</option>`;
    })
  ];
  selectEl.innerHTML = options.join('');

  if (current && cuentas.some((c) => c.numero_cuenta === current)) {
    selectEl.value = current;
  } else if (cuentas.length > 0) {
    selectEl.value = cuentas[0].numero_cuenta;
  } else {
    selectEl.value = '';
  }
}

export function renderCardSelectOptions(selectEl, tarjetas, selectedValue = '') {
  if (!selectEl) return;
  const current = selectedValue ? String(selectedValue) : selectEl.value;
  const options = [
    '<option value="" disabled>Seleccione una tarjeta</option>',
    ...tarjetas.map((t) => {
      const label = `${t.banco} · ${maskCardNumber(t.numero_tarjeta)} (${t.fecha_expiracion})`;
      return `<option value="${escapeHtml(t.id)}">${escapeHtml(label)}</option>`;
    })
  ];
  selectEl.innerHTML = options.join('');

  if (current && tarjetas.some((t) => String(t.id) === current)) {
    selectEl.value = current;
  } else if (tarjetas.length > 0) {
    selectEl.value = String(tarjetas[0].id);
  } else {
    selectEl.value = '';
  }
}

export function renderClientSelectOptions(selectEl, clientes, selectedValue = '') {
  if (!selectEl) return;
  const current = selectedValue !== '' ? String(selectedValue) : selectEl.value;
  const options = [
    '<option value="" disabled>Seleccione un cliente</option>',
    ...clientes.map((c) => `<option value="${escapeHtml(c.id)}">#${escapeHtml(c.id)} - ${escapeHtml(c.nombre)}</option>`)
  ];
  selectEl.innerHTML = options.join('');

  if (current && clientes.some((c) => String(c.id) === current)) {
    selectEl.value = current;
  } else if (clientes.length > 0) {
    selectEl.value = String(clientes[0].id);
  } else {
    selectEl.value = '';
  }
}

export function renderPagination(container, { currentPage, totalPages, total, limit }, prefix) {
  if (!container) return;
  if (!total) {
    container.innerHTML = '';
    return;
  }

  const start = (currentPage - 1) * limit + 1;
  const end = Math.min(total, currentPage * limit);

  const pageButtons = Array.from({ length: totalPages }, (_, index) => {
    const page = index + 1;
    const active = page === currentPage
      ? 'bg-purple-600 text-white'
      : 'text-slate-600 hover:bg-purple-50 hover:text-purple-600 border border-gray-200';
    return `<button type="button" data-page="${page}" data-testid="${prefix}-page-${page}" class="w-7 h-7 rounded-lg text-xs font-bold ${active}">${page}</button>`;
  }).join('');

  container.innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-white border-t border-gray-100 text-xs select-none">
      <div class="text-slate-500 font-medium">
        Mostrando <span class="font-bold text-slate-700">${start}-${end}</span> de <span class="font-bold text-slate-700">${total}</span> registros
      </div>
      <div class="flex items-center gap-1 flex-wrap">
        <button type="button" data-page="${currentPage - 1}" data-testid="${prefix}-prev" ${currentPage <= 1 ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg border border-gray-200 text-slate-600 font-semibold hover:bg-gray-50">Anterior</button>
        ${pageButtons}
        <button type="button" data-page="${currentPage + 1}" data-testid="${prefix}-next" ${currentPage >= totalPages ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg border border-gray-200 text-slate-600 font-semibold hover:bg-gray-50">Siguiente</button>
      </div>
    </div>
  `;
}

export function renderClientesTable(tbody, clientes) {
  if (!tbody) return;
  if (!clientes.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400 italic">No hay clientes registrados.</td></tr>';
    return;
  }

  tbody.innerHTML = clientes.map((c) => `
    <tr class="hover:bg-purple-50 transition-colors" data-testid="cliente-row-${escapeHtml(c.id)}">
      <td class="px-4 py-3 font-bold text-purple-700">#${escapeHtml(c.id)}</td>
      <td class="px-4 py-3 font-medium text-slate-800">${escapeHtml(c.nombre)}</td>
      <td class="px-4 py-3 text-slate-600">${escapeHtml(c.email)}</td>
      <td class="px-4 py-3 text-slate-600 font-mono">${escapeHtml(c.telefono)}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
        <button type="button" data-action="edit-cliente" data-id="${escapeHtml(c.id)}" data-testid="btn-edit-cliente-${escapeHtml(c.id)}" class="px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition-colors">Editar</button>
        <button type="button" data-action="delete-cliente" data-id="${escapeHtml(c.id)}" data-testid="btn-delete-cliente-${escapeHtml(c.id)}" class="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors">Eliminar</button>
      </td>
    </tr>
  `).join('');
}

export function renderCuentasTable(tbody, cuentas, clientNameMap) {
  if (!tbody) return;
  if (!cuentas.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-6 text-center text-slate-400 italic">No hay cuentas registradas.</td></tr>';
    return;
  }

  tbody.innerHTML = cuentas.map((c) => {
    const isBlocked = c.estado_cuenta === 'BLOQUEADA';
    const badgeClass = isBlocked
      ? 'bg-red-100 text-red-700'
      : 'bg-emerald-100 text-emerald-700';
    const ownerName = clientNameMap.get(Number(c.cliente_id)) || `Cliente #${c.cliente_id}`;

    return `
      <tr class="hover:bg-purple-50 transition-colors" data-testid="cuenta-row-${escapeHtml(c.numero_cuenta)}">
        <td class="px-4 py-3 font-bold text-purple-700">#${escapeHtml(c.id)}</td>
        <td class="px-4 py-3 font-medium text-slate-800">${escapeHtml(ownerName)}</td>
        <td class="px-4 py-3 font-mono text-slate-700">${escapeHtml(c.numero_cuenta)}</td>
        <td class="px-4 py-3 text-slate-600">${escapeHtml(c.alias)}</td>
        <td class="px-4 py-3 font-bold text-slate-800">${formatCurrency(c.saldo)}</td>
        <td class="px-4 py-3">
          <span class="text-xs font-bold px-2.5 py-0.5 rounded-full ${badgeClass}" data-testid="cuenta-badge-${escapeHtml(c.numero_cuenta)}">${escapeHtml(c.estado_cuenta || 'ACTIVA')}</span>
        </td>
        <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
          <button type="button" data-action="edit-cuenta" data-id="${escapeHtml(c.id)}" data-testid="btn-edit-cuenta-${escapeHtml(c.id)}" class="px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition-colors">Editar</button>
          <button type="button" data-action="delete-cuenta" data-id="${escapeHtml(c.id)}" data-testid="btn-delete-cuenta-${escapeHtml(c.id)}" class="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors">Eliminar</button>
        </td>
      </tr>
    `;
  }).join('');
}

export function renderTarjetasTable(tbody, tarjetas, clientNameMap) {
  if (!tbody) return;
  if (!tarjetas.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400 italic">No hay tarjetas registradas.</td></tr>';
    return;
  }

  tbody.innerHTML = tarjetas.map((t) => {
    const ownerName = clientNameMap.get(Number(t.cliente_id)) || `Cliente #${t.cliente_id}`;
    return `
      <tr class="hover:bg-purple-50 transition-colors" data-testid="tarjeta-row-${escapeHtml(t.id)}">
        <td class="px-4 py-3 font-bold text-purple-700">#${escapeHtml(t.id)}</td>
        <td class="px-4 py-3 font-medium text-slate-800">${escapeHtml(ownerName)}</td>
        <td class="px-4 py-3 text-slate-700">${escapeHtml(t.banco)}</td>
        <td class="px-4 py-3 font-mono text-slate-600">${escapeHtml(maskCardNumber(t.numero_tarjeta))}</td>
        <td class="px-4 py-3 font-mono text-slate-700">${escapeHtml(t.fecha_expiracion)}</td>
        <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
          <button type="button" data-action="edit-tarjeta" data-id="${escapeHtml(t.id)}" data-testid="btn-edit-tarjeta-${escapeHtml(t.id)}" class="px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition-colors">Editar</button>
          <button type="button" data-action="delete-tarjeta" data-id="${escapeHtml(t.id)}" data-testid="btn-delete-tarjeta-${escapeHtml(t.id)}" class="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors">Eliminar</button>
        </td>
      </tr>
    `;
  }).join('');
}

export function renderTransaccionesTable(tbody, transacciones) {
  if (!tbody) return;
  if (!transacciones.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-6 text-center text-slate-400 italic">No hay transacciones que coincidan con el filtro.</td></tr>';
    return;
  }

  tbody.innerHTML = transacciones.map((tx) => {
    const rowId = tx._id || tx.id;
    const isFailed = tx.estado === 'FALLIDA';
    const badgeClass = isFailed
      ? 'bg-red-100 text-red-700'
      : 'bg-emerald-100 text-emerald-700';

    return `
      <tr class="hover:bg-purple-50 transition-colors" data-testid="tx-row-${escapeHtml(rowId)}">
        <td class="px-4 py-3 font-medium text-slate-800">${escapeHtml(tx.quien)}</td>
        <td class="px-4 py-3 text-xs font-mono text-slate-600">${escapeHtml(tx.origen)} -> ${escapeHtml(tx.destino)}</td>
        <td class="px-4 py-3 font-bold text-slate-800">${formatCurrency(tx.monto)}</td>
        <td class="px-4 py-3 text-slate-600">${formatCurrency(tx.comision)}</td>
        <td class="px-4 py-3 uppercase text-xs font-semibold text-purple-700">${escapeHtml(tx.tipo)}</td>
        <td class="px-4 py-3">
          <span class="text-xs font-bold px-2.5 py-0.5 rounded-full ${badgeClass}">${escapeHtml(tx.estado)}</span>
          <div class="text-xs text-slate-400 mt-1">${escapeHtml(formatDate(tx.cuando))}</div>
        </td>
        <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
          <button type="button" data-action="edit-tx" data-id="${escapeHtml(rowId)}" class="px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition-colors">Editar</button>
          <button type="button" data-action="delete-tx" data-id="${escapeHtml(rowId)}" class="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors">Eliminar</button>
        </td>
      </tr>
    `;
  }).join('');
}

export function updateCardValidationUI(numeroInput, numeroFeedback, expInput, expFeedback, isEdit = false) {
  const numValue = numeroInput.value.trim();
  const expValue = expInput.value.trim();

  let numValid = true;
  if (!numValue && isEdit) {
    numeroInput.classList.remove('input-valid', 'input-invalid');
    numeroFeedback.textContent = 'Dejar vacío para conservar el número actual (enmascarado por seguridad).';
    numeroFeedback.className = 'text-xs text-slate-500 mt-1';
    numValid = true;
  } else if (!numValue) {
    numeroInput.classList.remove('input-valid', 'input-invalid');
    numeroFeedback.textContent = 'Debe contener exactamente 16 dígitos numéricos.';
    numeroFeedback.className = 'text-xs text-slate-500 mt-1';
    numValid = false;
  } else if (CARD_NUMBER_REGEX.test(numValue)) {
    numeroInput.classList.add('input-valid');
    numeroInput.classList.remove('input-invalid');
    numeroFeedback.textContent = 'Número de tarjeta válido (16 dígitos).';
    numeroFeedback.className = 'text-xs text-emerald-700 mt-1 font-medium';
  } else {
    numeroInput.classList.add('input-invalid');
    numeroInput.classList.remove('input-valid');
    numeroFeedback.textContent = 'Formato inválido: ingresa exactamente 16 dígitos numéricos.';
    numeroFeedback.className = 'text-xs text-red-600 mt-1 font-medium';
    numValid = false;
  }

  let expValid = true;
  if (!expValue) {
    expInput.classList.remove('input-valid', 'input-invalid');
    expFeedback.textContent = 'Usa el formato MM/AA (ejemplo: 12/28).';
    expFeedback.className = 'text-xs text-slate-500 mt-1';
    expValid = false;
  } else if (EXPIRATION_REGEX.test(expValue)) {
    expInput.classList.add('input-valid');
    expInput.classList.remove('input-invalid');
    expFeedback.textContent = 'Fecha en formato MM/AA válida.';
    expFeedback.className = 'text-xs text-emerald-700 mt-1 font-medium';
  } else {
    expInput.classList.add('input-invalid');
    expInput.classList.remove('input-valid');
    expFeedback.textContent = 'Formato inválido: usa MM/AA con mes entre 01 y 12.';
    expFeedback.className = 'text-xs text-red-600 mt-1 font-medium';
    expValid = false;
  }

  return numValid && expValid;
}
