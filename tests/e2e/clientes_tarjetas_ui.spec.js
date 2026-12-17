import { expect, test } from '@playwright/test';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

/**
 * Función auxiliar para abrir la aplicación y navegar a una pestaña específica.
 * Reutiliza los pasos iniciales de navegación igual que una función helper de E2E.
 */
async function irAPestana(page, tabName) {
  await page.goto('/');
  await page.getByTestId(`tab-${tabName}`).click();
  await expect(page.getByTestId(`panel-${tabName}`)).toBeVisible();
  await expect(page.getByTestId(`tab-${tabName}`)).toHaveAttribute('aria-selected', 'true');
}

/**
 * Función auxiliar para ubicar una fila específica dentro de una tabla paginada de 6 en 6.
 * Recorre las páginas desde la primera hasta encontrar el registro o llegar al final.
 */
async function buscarFilaEnTablaPaginada(page, rowTestId, paginationPrefix) {
  const row = page.getByTestId(rowTestId);
  const pagination = page.getByTestId(`${paginationPrefix}-pagination`);
  const prevBtn = page.getByTestId(`${paginationPrefix}-prev`);
  const nextBtn = page.getByTestId(`${paginationPrefix}-next`);
  const firstPageBtn = page.getByTestId(`${paginationPrefix}-page-1`);

  // Esperar a que la tabla paginada termine su carga inicial.
  await expect(pagination).toContainText('Mostrando');

  // Si la fila ya está visible en la página actual, no hace falta volver a la página 1.
  if ((await row.count()) > 0 && (await row.isVisible())) {
    return row;
  }

  // Si no estamos en la página 1, regresar y esperar a que termine de recargar la página 1.
  if ((await firstPageBtn.isVisible()) && (await prevBtn.isEnabled())) {
    await firstPageBtn.click();
    await expect(pagination).toContainText('Mostrando 1-');
  }

  for (let intento = 0; intento < 25; intento += 1) {
    if ((await row.count()) > 0 && (await row.isVisible())) {
      return row;
    }
    if (!(await nextBtn.isVisible()) || (await nextBtn.isDisabled())) {
      break;
    }
    const resumenPrevio = await pagination.textContent();
    await nextBtn.click();
    await expect(pagination).not.toHaveText(resumenPrevio || '');
  }

  return row;
}

test.describe('CRUD E2E de Clientes y Tarjetas en Interfaz Web', () => {
  const scope = createFixtureScope('e2e_ct');
  let clienteConCuenta;
  let clienteConTarjeta;
  let clienteTitularPaginacion;

  test.beforeAll(async () => {
    // Arrange global: sembramos 7 clientes y 7 tarjetas aislados en deuna_test_db
    // para garantizar al menos 2 páginas (paginación de 6 en 6) e integridad referencial.
    clienteConCuenta = await scope.createCliente({ nombre: 'Kerly Cliente Con Cuenta' });
    clienteConTarjeta = await scope.createCliente({ nombre: 'Kerly Cliente Con Tarjeta' });
    clienteTitularPaginacion = await scope.createCliente({ nombre: 'Kerly Titular Tarjetas' });

    await scope.createClientes(4, (index) => ({
      nombre: `Cliente Paginacion ${index + 1}`
    }));

    await scope.createCuenta({
      cliente_id: clienteConCuenta.id,
      banco: 'Banco Pichincha',
      saldo: 250.0,
      estado_cuenta: 'ACTIVA'
    });

    await scope.createTarjeta({
      cliente_id: clienteConTarjeta.id,
      banco: 'Banco Guayaquil',
      fecha_expiracion: '12/30'
    });

    await scope.createTarjetas(6, (index) => ({
      cliente_id: clienteTitularPaginacion.id,
      banco: index % 2 === 0 ? 'Banco Pichincha' : 'Produbanco',
      fecha_expiracion: '10/31'
    }));
  });

  test.afterAll(async () => {
    // Limpieza selectiva: elimina solo los registros creados por esta suite.
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('1. paginacion de 6 en 6 en la tabla de Clientes', async ({ page }) => {
    // Arrange: abrir la pestaña Clientes.
    await irAPestana(page, 'clientes');

    const filas = page.locator('#tbody-clientes tr');
    const paginacion = page.getByTestId('clientes-pagination');
    const btnAnterior = page.getByTestId('clientes-prev');
    const btnSiguiente = page.getByTestId('clientes-next');

    // Assert inicial: página 1 muestra exactamente 6 registros y Anterior está deshabilitado.
    await expect(filas).toHaveCount(6);
    await expect(paginacion).toContainText('Mostrando 1-6 de');
    await expect(btnAnterior).toBeDisabled();
    await expect(btnSiguiente).toBeEnabled();

    const primeraFilaPagina1 = await filas.first().textContent();

    // Act: avanzar a la página 2.
    await btnSiguiente.click();

    // Assert: la página 2 muestra desde el registro 7 con datos distintos y habilita Anterior.
    await expect(paginacion).toContainText('Mostrando 7-');
    await expect(btnAnterior).toBeEnabled();
    await expect(filas.first()).not.toHaveText(primeraFilaPagina1 || '');

    // Act: volver a la página 1 usando el botón Anterior.
    await btnAnterior.click();

    // Assert: regresa a la vista 1-6 con Anterior nuevamente deshabilitado.
    await expect(filas).toHaveCount(6);
    await expect(paginacion).toContainText('Mostrando 1-6 de');
    await expect(btnAnterior).toBeDisabled();
  });

  test('2. CRUD completo de Cliente en UI con modal de confirmacion al borrar', async ({ page }) => {
    // Arrange: datos únicos aislados para el nuevo cliente y su posterior edición.
    const nombreInicial = 'Kerly Nuevo Cliente UI';
    const nombreEditado = 'Kerly Cliente Actualizado UI';
    const email = scope.nextEmail('cli_ui');
    const telefonoInicial = scope.nextPhone();
    const telefonoEditado = scope.nextPhone();
    scope.trackCliente({ email, telefono: telefonoInicial });
    scope.trackCliente({ telefono: telefonoEditado });

    await irAPestana(page, 'clientes');

    // Act (Crear): abrir modal, completar formulario y guardar.
    await page.getByTestId('btn-nuevo-cliente').click();
    await expect(page.getByTestId('modal-cliente')).toBeVisible();
    await page.getByTestId('cliente-nombre').fill(nombreInicial);
    await page.getByTestId('cliente-email').fill(email);
    await page.getByTestId('cliente-telefono').fill(telefonoInicial);
    await page.getByTestId('btn-submit-cliente').click();

    // Assert (Crear): toast de éxito, modal cerrado y cliente visible en tabla.
    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('modal-cliente')).toBeHidden();

    const filaCliente = page.locator('#tbody-clientes tr').filter({ hasText: email });
    await expect(filaCliente).toBeVisible();
    await expect(filaCliente).toContainText(nombreInicial);
    await expect(filaCliente).toContainText(telefonoInicial);

    // Act (Editar): abrir modal de edición desde la fila y actualizar campos.
    await filaCliente.getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByTestId('modal-cliente')).toBeVisible();
    await expect(page.locator('#modal-cliente-title')).toContainText('Editar Cliente');
    await page.getByTestId('cliente-nombre').fill(nombreEditado);
    await page.getByTestId('cliente-telefono').fill(telefonoEditado);
    await page.getByTestId('btn-submit-cliente').click();

    // Assert (Editar): cambios reflejados en pantalla y toast verde.
    await expect(page.getByTestId('modal-cliente')).toBeHidden();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('toast-message')).toContainText('Cliente actualizado exitosamente');
    await expect(filaCliente).toContainText(nombreEditado);
    await expect(filaCliente).toContainText(telefonoEditado);

    // Act (Cancelar borrado): abrir modal de confirmación y presionar Cancelar.
    await filaCliente.getByRole('button', { name: 'Eliminar' }).click();
    const confirmModal = page.getByTestId('confirm-modal');
    await expect(confirmModal).toBeVisible();
    await expect(page.locator('#confirm-title')).toHaveText('Eliminar cliente');
    await page.getByTestId('confirm-cancel').click();

    // Assert (Cancelar borrado): el modal se cierra y el cliente permanece intacto.
    await expect(confirmModal).toBeHidden();
    await expect(filaCliente).toBeVisible();

    // Act (Confirmar borrado): abrir modal de confirmación y confirmar eliminación.
    await filaCliente.getByRole('button', { name: 'Eliminar' }).click();
    await expect(confirmModal).toBeVisible();
    await page.getByTestId('confirm-accept').click();

    // Assert (Confirmar borrado): toast verde y el cliente desaparece de la tabla.
    await expect(confirmModal).toBeHidden();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('toast-message')).toContainText('Cliente eliminado exitosamente');
    await expect(filaCliente).toHaveCount(0);
  });

  test('3. rechazo visual al intentar borrar cliente con cuentas o tarjetas vinculadas', async ({ page }) => {
    // Arrange: navegar a Clientes.
    await irAPestana(page, 'clientes');
    const confirmModal = page.getByTestId('confirm-modal');

    // Caso A: cliente con 1 cuenta vinculada.
    const filaConCuenta = await buscarFilaEnTablaPaginada(
      page,
      `cliente-row-${clienteConCuenta.id}`,
      'clientes'
    );
    await expect(filaConCuenta).toBeVisible();

    // Act (Caso A): intentar eliminar y confirmar en el modal.
    await page.getByTestId(`btn-delete-cliente-${clienteConCuenta.id}`).click();
    await expect(confirmModal).toBeVisible();
    await page.getByTestId('confirm-accept').click();

    // Assert (Caso A): rechazo visual con toast rojo y el cliente no se elimina.
    await expect(confirmModal).toBeHidden();
    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'error');
    await expect(page.getByTestId('toast-message')).toContainText(
      'No se puede eliminar el cliente porque tiene 1 cuenta(s) y 0 tarjeta(s) vinculadas.'
    );
    await expect(filaConCuenta).toBeVisible();

    // Caso B: cliente con 1 tarjeta vinculada.
    const filaConTarjeta = await buscarFilaEnTablaPaginada(
      page,
      `cliente-row-${clienteConTarjeta.id}`,
      'clientes'
    );
    await expect(filaConTarjeta).toBeVisible();

    // Act (Caso B): intentar eliminar y confirmar en el modal.
    await page.getByTestId(`btn-delete-cliente-${clienteConTarjeta.id}`).click();
    await expect(confirmModal).toBeVisible();
    await page.getByTestId('confirm-accept').click();

    // Assert (Caso B): rechazo visual con toast rojo y el cliente permanece en la tabla.
    await expect(confirmModal).toBeHidden();
    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'error');
    await expect(page.getByTestId('toast-message')).toContainText(
      'No se puede eliminar el cliente porque tiene 0 cuenta(s) y 1 tarjeta(s) vinculadas.'
    );
    await expect(filaConTarjeta).toBeVisible();
  });

  test('4. paginacion de 6 en 6 en la tabla de Tarjetas', async ({ page }) => {
    // Arrange: abrir la pestaña Tarjetas.
    await irAPestana(page, 'tarjetas');

    const filas = page.locator('#tbody-tarjetas tr');
    const paginacion = page.getByTestId('tarjetas-pagination');
    const btnAnterior = page.getByTestId('tarjetas-prev');
    const btnSiguiente = page.getByTestId('tarjetas-next');

    // Assert inicial: página 1 muestra 6 tarjetas y Anterior está deshabilitado.
    await expect(filas).toHaveCount(6);
    await expect(paginacion).toContainText('Mostrando 1-6 de');
    await expect(btnAnterior).toBeDisabled();
    await expect(btnSiguiente).toBeEnabled();

    const primeraFilaPagina1 = await filas.first().textContent();

    // Act: avanzar a la página 2.
    await btnSiguiente.click();

    // Assert: se muestran registros desde el 7 en adelante y Anterior se habilita.
    await expect(paginacion).toContainText('Mostrando 7-');
    await expect(btnAnterior).toBeEnabled();
    await expect(filas.first()).not.toHaveText(primeraFilaPagina1 || '');

    // Act: volver a la página 1.
    await btnAnterior.click();

    // Assert: regresa a 1-6 con 6 filas visibles.
    await expect(filas).toHaveCount(6);
    await expect(paginacion).toContainText('Mostrando 1-6 de');
    await expect(btnAnterior).toBeDisabled();
  });

  test('5. validacion visual y CRUD completo de Tarjeta con modal de confirmacion', async ({ page }) => {
    // Arrange: número único de 16 dígitos registrado en el scope para limpieza segura.
    const numeroTarjeta = scope.nextCardNumber();
    const ultimos4 = numeroTarjeta.slice(-4);
    const numeroEnmascarado = `**** **** **** ${ultimos4}`;
    scope.trackTarjeta({ numero_tarjeta: numeroTarjeta });

    await irAPestana(page, 'tarjetas');

    // Act (Validación inválida): abrir modal e ingresar número y fecha con formato incorrecto.
    await page.getByTestId('btn-nueva-tarjeta').click();
    await expect(page.getByTestId('modal-tarjeta')).toBeVisible();

    await page.getByTestId('tarjeta-cliente').selectOption(String(clienteTitularPaginacion.id));
    await page.getByTestId('tarjeta-banco').fill('Banco Guayaquil');
    await page.getByTestId('tarjeta-numero').fill('1234');
    await page.getByTestId('tarjeta-expiracion').fill('13/99');

    // Assert (Validación en tiempo real): feedback en rojo y bloqueo al enviar.
    await expect(page.getByTestId('tarjeta-numero-feedback')).toContainText(
      'Formato inválido: ingresa exactamente 16 dígitos numéricos.'
    );
    await expect(page.getByTestId('tarjeta-expiracion-feedback')).toContainText(
      'Formato inválido: usa MM/AA con mes entre 01 y 12.'
    );
    await page.getByTestId('btn-submit-tarjeta').click();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'error');
    await expect(page.getByTestId('modal-tarjeta')).toBeVisible();

    // Act (Crear válida): corregir con 16 dígitos y fecha MM/AA válida.
    await page.getByTestId('tarjeta-numero').fill(numeroTarjeta);
    await page.getByTestId('tarjeta-expiracion').fill('11/31');
    await expect(page.getByTestId('tarjeta-numero-feedback')).toContainText(
      'Número de tarjeta válido (16 dígitos).'
    );
    await expect(page.getByTestId('tarjeta-expiracion-feedback')).toContainText(
      'Fecha en formato MM/AA válida.'
    );
    await page.getByTestId('btn-submit-tarjeta').click();

    // Assert (Crear válida): toast de éxito, modal cerrado y tarjeta visible enmascarada.
    await expect(page.getByTestId('modal-tarjeta')).toBeHidden();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('toast-message')).toContainText('Tarjeta creada exitosamente');

    const filaTarjeta = page.locator('#tbody-tarjetas tr').filter({ hasText: numeroEnmascarado });
    await expect(filaTarjeta).toBeVisible();
    await expect(filaTarjeta).toContainText('Banco Guayaquil');
    await expect(filaTarjeta).toContainText('11/31');

    // Act (Editar): modificar banco y fecha de expiración.
    await filaTarjeta.getByRole('button', { name: 'Editar' }).click();
    await expect(page.getByTestId('modal-tarjeta')).toBeVisible();
    await expect(page.locator('#modal-tarjeta-title')).toContainText('Editar Tarjeta');
    await page.getByTestId('tarjeta-banco').fill('Produbanco');
    await page.getByTestId('tarjeta-expiracion').fill('08/32');
    await page.getByTestId('btn-submit-tarjeta').click();

    // Assert (Editar): cambios reflejados en la tabla.
    await expect(page.getByTestId('modal-tarjeta')).toBeHidden();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('toast-message')).toContainText('Tarjeta actualizada exitosamente');
    await expect(filaTarjeta).toContainText('Produbanco');
    await expect(filaTarjeta).toContainText('08/32');

    // Act (Cancelar borrado): verificar que Cancelar conserva la tarjeta.
    await filaTarjeta.getByRole('button', { name: 'Eliminar' }).click();
    const confirmModal = page.getByTestId('confirm-modal');
    await expect(confirmModal).toBeVisible();
    await expect(page.locator('#confirm-title')).toHaveText('Eliminar tarjeta');
    await page.getByTestId('confirm-cancel').click();

    // Assert (Cancelar borrado): modal cerrado y tarjeta sigue visible.
    await expect(confirmModal).toBeHidden();
    await expect(filaTarjeta).toBeVisible();

    // Act (Confirmar borrado): confirmar eliminación en el modal.
    await filaTarjeta.getByRole('button', { name: 'Eliminar' }).click();
    await expect(confirmModal).toBeVisible();
    await page.getByTestId('confirm-accept').click();

    // Assert (Confirmar borrado): toast verde y fila eliminada.
    await expect(confirmModal).toBeHidden();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('toast-message')).toContainText('Tarjeta eliminada exitosamente');
    await expect(filaTarjeta).toHaveCount(0);
  });
});
