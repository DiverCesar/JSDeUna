import { expect, test } from '@playwright/test';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

test.describe('Flujos principales E2E de Deuna', () => {
  const scope = createFixtureScope('e2e');
  let clienteOrigen;
  let clienteDestino;
  let cuentaOrigen;
  let cuentaDestino;
  let cuentaBloqueada;

  test.beforeAll(async () => {
    clienteOrigen = await scope.createCliente({ nombre: 'Lucia E2E Origen' });
    clienteDestino = await scope.createCliente({ nombre: 'Mateo E2E Destino' });

    cuentaOrigen = await scope.createCuenta({
      cliente_id: clienteOrigen.id,
      banco: 'Banco Pichincha',
      saldo: 300.0,
      estado_cuenta: 'ACTIVA'
    });

    cuentaDestino = await scope.createCuenta({
      cliente_id: clienteDestino.id,
      banco: 'Banco Guayaquil',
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

  test.afterAll(async () => {
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('1. carga inicial sin errores de consola ni peticiones HTTP 500', async ({ page }) => {
    const consoleErrors = [];
    const pageErrors = [];
    const serverErrors = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('response', (response) => {
      if (response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.url()}`);
      }
    });

    await page.goto('/');
    await expect(page.getByTestId('panel-operar')).toBeVisible();
    await expect(page.getByTestId('transfer-origen')).toContainText(cuentaOrigen.numero_cuenta);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('2. navegacion fluida entre las 5 pestanas principales', async ({ page }) => {
    await page.goto('/');

    const tabs = ['operar', 'clientes', 'cuentas', 'tarjetas', 'transacciones'];
    for (const tab of tabs) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect(page.getByTestId(`panel-${tab}`)).toBeVisible();
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-selected', 'true');

      for (const other of tabs.filter((item) => item !== tab)) {
        await expect(page.getByTestId(`panel-${other}`)).toBeHidden();
      }
    }
  });

  test('3. creacion y visualizacion de un cliente en la tabla paginada', async ({ page }) => {
    const email = scope.nextEmail('ui');
    const telefono = scope.nextPhone();
    const nombre = 'Valeria Prueba E2E';
    scope.trackCliente({ email, telefono });

    await page.goto('/');
    await page.getByTestId('tab-clientes').click();
    await expect(page.getByTestId('panel-clientes')).toBeVisible();

    await page.getByTestId('btn-nuevo-cliente').click();
    await expect(page.getByTestId('modal-cliente')).toBeVisible();

    await page.getByTestId('cliente-nombre').fill(nombre);
    await page.getByTestId('cliente-email').fill(email);
    await page.getByTestId('cliente-telefono').fill(telefono);
    await page.getByTestId('btn-submit-cliente').click();

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('modal-cliente')).toBeHidden();
    await expect(page.getByTestId('tabla-clientes')).toContainText(nombre);
    await expect(page.getByTestId('tabla-clientes')).toContainText(email);
  });

  test('4. transferencia exitosa muestra toast y actualiza el saldo en pantalla', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('transfer-origen')).toContainText(cuentaOrigen.numero_cuenta);

    await page.getByTestId('transfer-origen').selectOption(cuentaOrigen.numero_cuenta);
    await expect(page.getByTestId('transfer-origen-saldo')).toContainText('$300.00');

    await page.getByTestId('transfer-destino').fill(cuentaDestino.numero_cuenta);
    await page.getByTestId('transfer-monto').fill('50');
    await page.getByTestId('btn-submit-transferencia').click();

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'success');
    await expect(page.getByTestId('toast-message')).toContainText('Transferencia realizada con éxito');

    await expect(page.getByTestId('transfer-origen-saldo')).toContainText('$249.60');
    await expect(page.getByTestId(`cuenta-saldo-${cuentaOrigen.numero_cuenta}`)).toHaveText('$249.60');
  });

  test('5. rechazo visual ante saldo insuficiente y cuenta bloqueada', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('transfer-origen')).toContainText(cuentaOrigen.numero_cuenta);

    await page.getByTestId('transfer-origen').selectOption(cuentaOrigen.numero_cuenta);
    await page.getByTestId('transfer-destino').fill(cuentaDestino.numero_cuenta);
    await page.getByTestId('transfer-monto').fill('9999');
    await page.getByTestId('btn-submit-transferencia').click();

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'error');
    await expect(page.getByTestId('toast-message')).toContainText('Saldo insuficiente');
    await expect(page.getByTestId('transfer-origen-saldo')).toContainText('$249.60');

    await page.getByTestId('transfer-origen').selectOption(cuentaBloqueada.numero_cuenta);
    await page.getByTestId('transfer-destino').fill(cuentaDestino.numero_cuenta);
    await page.getByTestId('transfer-monto').fill('15');
    await page.getByTestId('btn-submit-transferencia').click();

    await expect(page.getByTestId('toast')).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveAttribute('data-toast-type', 'error');
    await expect(page.getByTestId('toast-message')).toContainText('La cuenta origen está bloqueada');
    await expect(page.getByTestId(`cuenta-saldo-${cuentaBloqueada.numero_cuenta}`)).toHaveText('$500.00');
  });
});
