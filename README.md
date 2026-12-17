# JSDeUna

Aplicación web para simular operaciones bancarias inmediatas. El backend está construido con Node.js (ESM), Express 4 y MongoDB; el frontend está modularizado en JavaScript ESM y CSS local compatible con una política Content-Security-Policy estricta.

## Contenido

- [Funcionalidades](#funcionalidades)
- [Tecnologías](#tecnologías)
- [Requisitos](#requisitos)
- [Instalación y configuración](#instalación-y-configuración)
- [Ejecución](#ejecución)
- [Seguridad (AppSec)](#seguridad-appsec)
- [API REST](#api-rest)
- [Pruebas, cobertura y rendimiento](#pruebas-cobertura-y-rendimiento)
- [Estructura del proyecto](#estructura-del-proyecto)

## Funcionalidades

- CRUD REST completo para Clientes, Cuentas, Tarjetas y Transacciones.
- Paginación del lado del servidor para Clientes y Tarjetas (6 registros por defecto).
- Transferencias entre cuentas con comisión interbancaria de `$0.40` (`$0.00` mismo banco), validación de estado de cuenta y débito atómico condicional en MongoDB para prevenir condiciones de carrera y saldos negativos.
- Recargas de cuentas con tarjeta validando titularidad y vigencia (`MM/AA`).
- Integridad referencial: bloquea con `409 Conflict` la eliminación de clientes con cuentas o tarjetas vinculadas.
- Historial de transacciones confirmadas y fallidas con filtros por tipo y estado.
- Interfaz web organizada en 5 pestañas (`Operar`, `Clientes`, `Cuentas`, `Tarjetas`, `Transacciones`) con modales, confirmación explícita antes de borrar, validación visual inmediata y notificaciones toast.

## Tecnologías

- Node.js 22+ (ECMAScript Modules).
- Express 4 y driver oficial `mongodb` (`^7.10.1`).
- Seguridad: `helmet`, `cors`, `express-rate-limit` y sanitizador recursivo anti-NoSQL Injection.
- Frontend modular en `public/js/` y estilos en `public/css/styles.css` sin código en línea.
- Pruebas y calidad: Jest + Supertest, Playwright E2E, Apache JMeter 5.6+, ESLint Flat Config y SonarQube (`coverage/lcov.info`).

## Requisitos

- Node.js 22 o superior.
- npm.
- MongoDB local o una URL válida de MongoDB Atlas accesible desde la máquina.
- Apache JMeter 5.6+ (opcional, para ejecutar los planes en `performance/`).

## Instalación y configuración

Instala dependencias:

```bash
npm install
```

Crea el archivo local de variables de entorno:

```bash
cp .env.example .env
```

En Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Variables de entorno principales:

| Variable | Uso | Valor de ejemplo |
|---|---|---|
| `PORT` | Puerto HTTP de la aplicación | `3000` |
| `MONGO_URI` | URI de conexión a MongoDB | `mongodb://localhost:27017/` |
| `DB_NAME` | Nombre de la base de datos | `deuna_db` |
| `IP_ADDRESS` | IP usada por el seed inicial | `127.0.0.1` |
| `ALLOWED_ORIGINS` | Orígenes permitidos en CORS (separados por coma) | `http://localhost:3000` |
| `ENABLE_RATE_LIMIT` | Activa/desactiva rate-limit en endpoints financieros (`true` por defecto) | `true` |

No subas `.env` al repositorio. Las pruebas automatizadas cargan `.env.test` y operan sobre `deuna_test_db` mediante fixtures aislados en `tests/helpers/fixtures.js`.

## Ejecución

Iniciar normalmente:

```bash
npm start
```

Modo desarrollo con reinicio automático:

```bash
npm run dev
```

Abre la URL configurada según `PORT` (por defecto `http://localhost:3000`). Al iniciar, `server.js` conecta a MongoDB, ejecuta `seedDatabase()` (solo inserta si las colecciones están vacías) y levanta el servidor HTTP.

## Seguridad (AppSec)

Toda la configuración defensiva está centralizada en `src/config/security.js`:

- **Helmet y cabeceras HTTP:** CSP estricta (`default-src 'self'`, sin `'unsafe-inline'` ni `'unsafe-eval'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` y `x-powered-by` deshabilitado.
- **CORS restringido:** acepta únicamente los orígenes declarados en `ALLOWED_ORIGINS`.
- **Anti-NoSQL Injection:** `noSqlSanitizer` inspecciona recursivamente `req.body`, `req.query` y `req.params`, rechazando con HTTP `400` claves que comiencen con `$` o contengan `.`.
- **Rate Limiting:** `express-rate-limit` sobre `/api/deuna/transferencia` y `/api/deuna/recarga` (HTTP `429` al superar el límite), desactivable con `ENABLE_RATE_LIMIT=false` para pruebas de carga.
- **Límite de payload:** `express.json({ limit: '100kb' })` (HTTP `413` ante cuerpos excesivos).

Documentación y evidencias de auditoría OWASP ZAP disponibles en `guiaSecurity.md`, `explicacionSecurity.md` y `out/`.

## API REST

### URL base y formato

Todos los endpoints viven bajo `/api/deuna` y aceptan/responden JSON (`Content-Type: application/json`).

### Resumen de endpoints

| Entidad / operación | Método | Endpoint | Descripción |
|---|---|---|---|
| Clientes | GET | `/api/deuna/clientes` | Lista clientes paginados (`page`, `limit`). |
| Clientes | GET | `/api/deuna/clientes?all=true` | Lista todos los clientes. |
| Clientes | GET | `/api/deuna/clientes/:id` | Busca por ID numérico, ObjectId, email o teléfono. |
| Clientes | POST | `/api/deuna/clientes` | Crea un cliente (valida nombre, email y teléfono `09XXXXXXXX`). |
| Clientes | PUT | `/api/deuna/clientes/:id` | Actualiza campos de un cliente validando duplicados. |
| Clientes | DELETE | `/api/deuna/clientes/:id` | Elimina si no tiene cuentas ni tarjetas vinculadas (`409` si las tiene). |
| Cuentas | GET | `/api/deuna/cuentas` | Lista todas las cuentas. |
| Cuentas | GET | `/api/deuna/cuentas/:id` | Busca por número de cuenta, ID numérico u ObjectId. |
| Cuentas | POST | `/api/deuna/cuentas` | Crea una cuenta validando campos y duplicados. |
| Cuentas | PUT | `/api/deuna/cuentas/:id` | Actualiza alias, saldo, banco o estado (`ACTIVA`/`BLOQUEADA`). |
| Cuentas | DELETE | `/api/deuna/cuentas/:id` | Elimina por número de cuenta, ID numérico u ObjectId. |
| Tarjetas | GET | `/api/deuna/tarjetas` | Lista tarjetas paginadas (`page`, `limit`). |
| Tarjetas | GET | `/api/deuna/tarjetas?all=true` | Lista todas las tarjetas. |
| Tarjetas | GET | `/api/deuna/tarjetas/:id` | Busca por ID numérico, ObjectId o número de 16 dígitos. |
| Tarjetas | POST | `/api/deuna/tarjetas` | Crea una tarjeta validando titular, 16 dígitos y `MM/AA`. |
| Tarjetas | PUT | `/api/deuna/tarjetas/:id` | Actualiza campos de una tarjeta. |
| Tarjetas | DELETE | `/api/deuna/tarjetas/:id` | Elimina una tarjeta. |
| Transacciones | GET | `/api/deuna/transacciones` | Lista transacciones ordenadas de más reciente a más antigua. |
| Transacciones | GET | `/api/deuna/transacciones/:id` | Busca por ID numérico u ObjectId. |
| Transacciones | POST | `/api/deuna/transacciones` | Registra una transacción manual. |
| Transacciones | PUT | `/api/deuna/transacciones/:id` | Actualiza campos de una transacción. |
| Transacciones | DELETE | `/api/deuna/transacciones/:id` | Elimina una transacción. |
| Semilla | POST | `/api/deuna/seed` | Inserta datos iniciales en colecciones vacías. |
| Transferencias | POST | `/api/deuna/transferencia` | Ejecuta transferencia atómica con comisión interbancaria de `$0.40`. |
| Recargas | POST | `/api/deuna/recarga` | Recarga una cuenta con tarjeta vigente del titular. |

### Códigos HTTP comunes

| Código | Significado |
|---|---|
| `200 OK` | Consulta, actualización, eliminación u operación completada. |
| `201 Created` | Registro creado correctamente. |
| `400 Bad Request` | Datos inválidos, regla de negocio incumplida o payload NoSQL bloqueado. |
| `404 Not Found` | Registro no encontrado. |
| `409 Conflict` | Dato duplicado o eliminación bloqueada por integridad referencial. |
| `413 Payload Too Large` | Cuerpo JSON superior a `100kb`. |
| `429 Too Many Requests` | Límite de tasa excedido en `/transferencia` o `/recarga`. |
| `500 Internal Server Error` | Error inesperado del servidor o base de datos. |

## Pruebas, cobertura y rendimiento

### 1. Análisis estático (ESLint)

```bash
npm run lint
```

### 2. Pruebas unitarias, CRUD y transversales (Jest + Supertest)

El proyecto cuenta con **12 suites (98 pruebas)** organizadas en `tests/unit/`, `tests/entidades/` y `tests/transversales/`. Reporta cobertura en `text` y `lcov` (`coverage/lcov.info`) sobre `src/**/*.js` y se integra con SonarQube mediante `sonar-project.properties`.

```bash
npm test
npm test -- --coverage
```

| Categoría | Suites |
|---|---|
| Unitarias (`tests/unit/`) | `logic.test.js`, `db.test.js`, `routes_errors.test.js`, `security.test.js`, `security_edge_cases.test.js` |
| Entidades (`tests/entidades/`) | `cliente_crud.test.js`, `cuentas_crud.test.js`, `tarjeta_crud.test.js`, `transaccion_crud.test.js` |
| Transversales (`tests/transversales/`) | `transferencia.test.js`, `recarga.test.js`, `concurrencia_limites.test.js` |

### 3. Pruebas E2E en navegador real (Playwright)

Ejecuta **10 pruebas E2E** (`tests/e2e/flujos_principales.spec.js` y `tests/e2e/clientes_tarjetas_ui.spec.js`) levantando automáticamente `server.js` contra `.env.test` en un puerto dedicado:

```bash
npx playwright install chromium
npm run test:e2e
```

### 4. Pruebas de carga y pico (Apache JMeter 5.6+)

Prepara datos consistentes en `deuna_test_db`:

```bash
npm run test:stress:prepare
```

Levanta el servidor contra `deuna_test_db` sin rate-limit y ejecuta el plan de estrés o pico:

```bash
PORT=3000 ENABLE_RATE_LIMIT=false DB_NAME=deuna_test_db npm start

jmeter -n -t performance/deuna_stress.jmx -l performance/resultados.jtl -e -o performance/reporte_html
jmeter -n -t performance/deuna_spike.jmx -l performance/spike.jtl -e -o performance/reporte_spike
```

### 5. Auditoría de dependencias y SonarQube

```bash
npm audit --omit=dev
sonar-scanner
```

Para agregar nuevas pruebas siguiendo el patrón de fixtures aislados, consulta [CONTRIBUIR_PRUEBAS.md](CONTRIBUIR_PRUEBAS.md).

## Estructura del proyecto

```text
server.js                     Punto de entrada: conexión a MongoDB, seed y listen HTTP
src/
  app.js                      Configuración de la instancia Express y montaje de rutas
  config/security.js          Helmet/CSP, CORS, sanitizador NoSQL, rate-limit y límite JSON
  db/index.js                 Conexión única MongoDB, colecciones y seedDatabase
  lib/logic.js                Comisión interbancaria, expiración MM/AA, serialización y paginación
  routes/                     Rutas REST (clientes, cuentas, tarjetas, transacciones, deuna)
  services/                   Lógica de negocio y acceso a colecciones
public/
  index.html                  Interfaz web sin scripts ni estilos en línea
  css/styles.css              Estilos locales compatibles con CSP estricta
  js/                         Módulos frontend (api.js, ui.js, app.js)
tests/
  helpers/fixtures.js         Fábrica de fixtures aislados y limpieza selectiva
  unit/                       Pruebas unitarias, errores HTTP 500 y seguridad ofensiva
  entidades/                  Suites CRUD HTTP por entidad
  transversales/              Flujos de transferencia, recarga y concurrencia
  e2e/                        Suites Playwright en navegador real
performance/
  deuna_stress.jmx            Plan JMeter de carga sostenida y estrés transaccional
  deuna_spike.jmx             Plan JMeter de pico de tráfico (80 usuarios en 5s)
  prepare_stress.js           Script de seed y normalización de saldos para carga
out/                          Reportes HTML y capturas de evidencias (OWASP ZAP y JMeter)
```
