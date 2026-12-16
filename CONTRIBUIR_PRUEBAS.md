# Guia para Contribuir con Pruebas en JSDeUna

Esta guia describe como agregar pruebas incrementales y aisladas sobre `deuna_test_db` sin colisiones entre desarrolladores ni entre suites.

## Estructura de carpetas

- `tests/unit/`: pruebas unitarias puras o con mocks de `src/db/index.js` (logica, seguridad, errores HTTP 500).
- `tests/entidades/`: pruebas CRUD HTTP con Supertest por entidad (`clientes`, `cuentas`, `tarjetas`, `transacciones`).
- `tests/transversales/`: flujos de negocio que cruzan multiples colecciones (`transferencia`, `recarga`, `seed`).
- `tests/e2e/`: pruebas de interfaz en navegador con Playwright (`*.spec.js`).
- `tests/helpers/fixtures.js`: fabrica de datos aislados y limpieza selectiva por suite.
- `performance/`: plan de carga y estres para Apache JMeter (`deuna_stress.jmx`) y preparacion de datos (`prepare_stress.js`).

## Uso obligatorio de `tests/helpers/fixtures.js`

Cada archivo de prueba que toque MongoDB debe crear su propio alcance de fixtures con un prefijo unico usando `createFixtureScope('<prefijo>')` y liberar solo sus registros al terminar:

```js
import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import app from '../../src/app.js';
import { closeTestDatabase, createFixtureScope } from '../helpers/fixtures.js';

describe('Nueva suite de entidad', () => {
  const scope = createFixtureScope('mi_modulo');
  let cliente;

  beforeAll(async () => {
    cliente = await scope.createCliente({ nombre: 'Usuario Base' });
  });

  afterAll(async () => {
    await scope.cleanup();
    await closeTestDatabase();
  });

  test('crea un recurso y registra su limpieza', async () => {
    const payload = scope.buildCuenta({ cliente_id: cliente.id, saldo: 100 });
    const res = await request(app).post('/api/deuna/cuentas').send(payload);
    expect(res.status).toBe(201);
  });
});
```

Reglas clave del helper:
- Nunca usar IDs fijos globales (`1`, `9999`, etc.) ni `deleteMany({})` sobre toda la coleccion.
- Usar `scope.build*` o `scope.create*` para generar IDs, correos, telefonos (`09XXXXXXXX`), cuentas y tarjetas (`16` digitos) unicos.
- Si una prueba crea registros directamente por HTTP sin `build*`, registrarlos con `scope.trackCliente`, `scope.trackCuenta`, `scope.trackTarjeta` o `scope.trackTransaccion` para que `scope.cleanup()` los elimine.

## Como agregar pruebas por tipo

### 1. Entidades (`tests/entidades/<entidad>_crud.test.js`)
- Importar `app` desde `../../src/app.js` y enviar peticiones con `supertest`.
- Cubrir alta (`201`), consulta (`200`/`404`), actualizacion (`200`/`400`/`404`/`409`) y borrado (`200`/`404`/`409`).
- Verificar persistencia real consultando `getCollections()` cuando aplique.

### 2. Transversales (`tests/transversales/<flujo>.test.js`)
- Sembrar las entidades involucradas en `beforeEach` y ejecutar `await scope.cleanup()` en `afterEach`.
- Comprobar tanto la respuesta HTTP como los efectos colaterales en MongoDB (saldos actualizados y auditoria `CONFIRMADA`/`FALLIDA` en `transacciones`).

### 3. E2E con Playwright (`tests/e2e/<flujo>.spec.js`)
- Importar `test` y `expect` desde `@playwright/test`.
- Seleccionar elementos mediante `page.getByTestId('...')` (evitar selectores fragiles por clases CSS).
- Crear los datos previos con `createFixtureScope` en `test.beforeAll` y limpiar en `test.afterAll`.

## Comandos de verificacion

```bash
# Analisis estatico
npm run lint

# Pruebas unitarias, entidades y transversales con cobertura (text + lcov)
npm test -- --coverage

# Pruebas E2E en navegador (levanta server.js automaticamente con .env.test)
npm run test:e2e

# Preparar deuna_test_db antes de ejecutar JMeter
npm run test:stress:prepare
```

## Ejecucion de pruebas de carga con JMeter 5.6+

1. Preparar datos consistentes en `deuna_test_db`:
   ```bash
   npm run test:stress:prepare
   ```
2. Levantar la API apuntando a `deuna_test_db` y con rate limit desactivado para la prueba de carga:
   ```bash
   DB_NAME=deuna_test_db ENABLE_RATE_LIMIT=false PORT=3000 npm start
   ```
3. Ejecutar el plan en modo no-GUI (sobrescribiendo `HOST` y `PORT` si es necesario):
   ```bash
   jmeter -n -t performance/deuna_stress.jmx -JHOST=localhost -JPORT=3000 -l performance/results.jtl
   ```
