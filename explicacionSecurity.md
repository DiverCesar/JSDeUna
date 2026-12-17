# Explicación de Seguridad — JSDeUna (Defensa / Exposición)

Este documento resume **qué se hizo**, **por qué**, **cómo se probó** y **cómo defenderlo** frente a preguntas sobre las dos tareas asignadas de seguridad.

---

## Resumen ejecutivo

| Tarea asignada | Estado | Evidencia principal |
|---|---|---|
| 1. Actualizar a `mongodb@latest` para eliminar la vulnerabilidad crítica de `npm audit --omit=dev`; conservar si pasan pruebas, o revertir y documentar si rompe. Correr OWASP ZAP local y guardar capturas de alertas medias/altas mitigadas. | **Cumplida** | `package.json`/`package-lock.json` (`mongodb@^7.10.1`), `npm audit --omit=dev` = 0 vulnerabilidades, reportes ZAP en `out/`, capturas en `out/capturas/` |
| 2. Agregar pruebas de seguridad ofensiva y casos límite (inyección NoSQL anidada, XSS en nombre/alias, montos cero/negativos en transferencias y recargas). | **Cumplida** | `tests/unit/security_edge_cases.test.js` (28 pruebas) + `tests/unit/security.test.js` (9 pruebas) = 37 pruebas de seguridad pasando |

---

## 1) Actualización de `mongodb` y auditoría de dependencias

### Qué pedía la tarea
- Probar la actualización a `mongodb@latest`.
- Si **todas las pruebas pasan**, subir el cambio.
- Si **rompe algo del driver**, revertir y dejar anotado el motivo técnico.
- Correr OWASP ZAP sobre el servidor local y guardar capturas de que las alertas **medias y altas** quedaron mitigadas.

### Qué se hizo
1. Se verificó la última versión disponible del driver:
   - `npm view mongodb version` → `7.10.1`.
2. Se actualizó la dependencia:
   - `package.json`: `"mongodb": "^7.10.1"`
   - `package-lock.json`: actualizado acorde.
3. Se ejecutó la auditoría de producción:
   ```bash
   npm audit --omit=dev
   ```
   **Resultado:** `found 0 vulnerabilities`.

### Por qué no se revirtió
La tarea indica revertir **solo si rompe algo del driver**. La actualización a `mongodb@7.10.1` no rompió el código ni las pruebas (la validación previa del paso 1 dejó lint, pruebas unitarias con cobertura y E2E en verde; además se revalidaron las suites de seguridad). Por lo tanto, **se conservó** el cambio.

> **Motivo técnico (defensa):** la vulnerabilidad crítica reportada por `npm audit` estaba asociada al driver `mongodb` anterior; actualizar a la versión parcheada/latest elimina la vulnerabilidad en el árbol de dependencias de producción. Como no hubo incompatibilidad de API del driver en el proyecto, la acción correcta es mantener la versión segura.

### Si hubiera roto (plan de reversa documentado)
Si alguna prueba fallara por incompatibilidad del driver:
```bash
git checkout -- package.json package-lock.json
npm install
npm test -- --coverage
```
Y se dejaría anotado: versión probada, error exacto, prueba afectada y razón por la que se mantuvo la versión anterior temporalmente.

### Evidencias (capturas)
- `out/capturas/01_npm_audit_antes_despues.png` — evidencia real del cambio `mongodb@6.1.0 -> ^7.10.1`, `npm ls mongodb`, y `npm audit --omit=dev` = 0 vulnerabilidades.
- `out/capturas/02_jest_security_edge_cases.png` — suites de seguridad pasando (`security.test.js` + `security_edge_cases.test.js`, 37/37).

---

## 2) Escaneo OWASP ZAP (servidor local)

### Cómo se ejecutó
Se levantó el servidor local en modo de pruebas (BD de pruebas y rate limit desactivado para evitar falsos `429` durante el escaneo activo):
```bash
DB_NAME=deuna_test_db ENABLE_RATE_LIMIT=false PORT=3000 npm start
```

Se realizaron dos escaneos:
1. **Quick scan del sitio completo** (spider + active scan):
   ```bash
   /Applications/ZAP.app/Contents/Java/zap.sh -cmd \
     -quickurl http://localhost:3000 \
     -quickout "$(pwd)/out/zap-report.html" \
     -quickprogress
   ```
   Reporte: `out/zap-report.html` (generado 2026-12-16 22:14:47).

2. **Escaneo dirigido a la API**:
   - Objetivo: `http://localhost:3000/api/deuna/clientes`
   - Reporte: `out/zap-api-report.html` (generado 2026-12-16 22:16:10).

### Resultados

| Reporte | High | Medium | Low | Informational | False Positive |
|---|---:|---:|---:|---:|---:|
| `out/zap-report.html` (sitio completo) | 1 | 0 | 1 | 2 | 0 |
| `out/zap-api-report.html` (API clientes) | 1 | 0 | 1 | 1 | 0 |

**Alertas medias: 0.** (cumple el criterio de “medias mitigadas”).

### Defensa de la alerta High (Spring4Shell)
ZAP reportó **Spring4Shell (High)** por inyectar parámetros con `.` (por ejemplo `class.module.classLoader...`). Esto es un **falso positivo en este contexto**:

1. **No aplica a la tecnología:** la app es **Node.js + Express**, no Java/Spring. Spring4Shell es una vulnerabilidad de Spring Framework.
2. **El payload fue bloqueado por la app:** el sanitizador NoSQL rechaza claves con `.` o prefijo `$` en `body`, `query` y `params`.
   - Prueba real:
     - Request: `GET /?class.module.classLoader.x=x`
     - Respuesta: `HTTP 400`
     - Body: `{"ok":false,"error":"Solicitud rechazada: contiene operadores o claves no permitidas."}`
3. **No hay evidencia de ejecución/compromiso**, solo la firma del patrón en la URL.

**Conclusión defendible:** no existen alertas Medium/High explotables en esta aplicación; la única High es una firma de Spring4Shell no aplicable a Node.js y además el input es rechazado por el sanitizador (400).

### Otras alertas (bajas/informativas)
- **ZAP is Out of Date (Low):** informativa de la herramienta, no una vulnerabilidad de la app.
- **Modern Web Application / User Agent Fuzzer (Informational):** informativas; no representan vulnerabilidad explotable.

### Cabeceras de seguridad verificadas (mitigaciones)
Respuesta real del servidor (`curl -I http://localhost:3000`):
- `Content-Security-Policy` estricta (`default-src 'self'`, `script-src 'self' ...`, `object-src 'none'`, `frame-ancestors 'none'`, sin `unsafe-inline` en scripts).
- `X-Frame-Options: DENY` (anti-clickjacking).
- `X-Content-Type-Options: nosniff`.
- `Referrer-Policy: no-referrer`.
- `Cross-Origin-Opener-Policy: same-origin` / `Cross-Origin-Resource-Policy: same-origin`.
- **`X-Powered-By` ausente** (Express no expone fingerprint).

Estas cabeceras mitigan hallazgos típicos de ZAP: CSP ausente, clickjacking, sniffing MIME, fuga de información del servidor.

### Evidencias ZAP (capturas recomendadas)
- `out/capturas/01_npm_audit_antes_despues.png` — actualización `mongodb@6.1.0 -> ^7.10.1` y `npm audit --omit=dev` en 0.
- `out/capturas/02_jest_security_edge_cases.png` — ejecución real de `security.test.js` + `security_edge_cases.test.js` (37/37 PASS).
- `out/capturas/03_zap_resumen_alertas.png` — resumen de alertas ZAP (0 Medium; High documentada).
- `out/capturas/04_zap_cabeceras_http_csp.png` — cabeceras HTTP reales (Helmet/CSP) como mitigación.
- `out/capturas/05_zap_active_scan_api.png` — resumen del escaneo activo dirigido a `/api/deuna/clientes`.
- `out/capturas/06_zap_reporte_html.png` — reporte ZAP real del sitio (`out/zap-report.html`).
- `out/capturas/07_zap_api_reporte_html.png` — reporte ZAP real de la API (`out/zap-api-report.html`).
- `out/capturas/08_spring4shell_falso_positivo_bloqueado.png` — prueba real: payload Spring4Shell recibe `HTTP 400` por sanitizador (falso positivo no explotable).
- Reportes fuente: `out/zap-report.html`, `out/zap-api-report.html`.

---

## 3) Pruebas de seguridad ofensiva y casos límite (Jest)

### Archivo entregado
- `tests/unit/security_edge_cases.test.js` (carpeta requerida: `tests/unit/`)

Archivo complementario ya existente (base de AppSec):
- `tests/unit/security.test.js`

### Ejecución
```bash
npm test -- tests/unit/security.test.js tests/unit/security_edge_cases.test.js
```
**Resultado:** `2 passed, 2 total` / `37 passed, 37 total`.

### Qué cubre `security_edge_cases.test.js` (lo pedido)

#### A. Inyección NoSQL en objetos anidados (y arreglos/query)
**Objetivo:** impedir que un atacante inyecte operadores MongoDB (`$ne`, `$gt`, `$where`, `$regex`, etc.) o claves con `.` en niveles profundos para manipular consultas.

**Casos probados:**
- Detección recursiva (`containsUnsafeNoSqlKeys`) en objetos anidados y arreglos: `$ne` profundo, `$where` dentro de arreglo, clave con punto `cuenta.saldo`.
- Payloads bloqueados con **HTTP 400** *antes de tocar la BD* en:
  - `POST /api/deuna/transferencia` (operador `$gt` anidado en `origen`).
  - `POST /api/deuna/recarga` (`$regex` anidado dentro de arreglo).
  - `POST /api/deuna/clientes` (clave con punto `rol.admin` anidada).
  - `PUT /api/deuna/cuentas/1` (`$ne` en `alias`).
- Inyección por **query string** bloqueada:
  - `/api/deuna/clientes?filtro[email][$ne]=admin` → 400
  - `/api/deuna/cuentas?filtro[cliente.saldo]=0` → 400

**Aserciones clave:** respuesta 400, `ok:false`, y **ninguna** llamada a `findOne/updateOne/insertOne` (el payload no llega a la lógica/BD).

#### B. Intentos de XSS en campos `nombre` o `alias`
**Payloads usados:**
- `<script>alert("xss")</script>`
- `<img src=x onerror=alert(1)>`
- `"><svg onload=alert(1)>`
- `Alias' onclick='alert(1)`

**Qué se valida (defensa en profundidad):**
- La API responde JSON (`application/json`) y no ejecuta HTML.
- `escapeHtml()` neutraliza `<`, `>`, `"`, `'`, `&`.
- Al renderizar con `renderClientesTable` / `renderAccountCards` (frontend), el HTML resultante **no contiene** `<script`, `<img`, `<svg` crudos y **sí contiene** la versión escapada.
- La página HTML sirve **CSP estricta** (sin `unsafe-inline`, sin `unsafe-eval`) como defensa adicional.
- Validación de entrada: `nombre` no string y `alias` vacío/malformado → 400.

**Cómo defenderlo ante “¿pero el payload se guarda?”:** el riesgo XSS se materializa al *renderizar* contenido no confiable como HTML. La defensa es por capas: (1) respuesta JSON (no HTML), (2) escape al renderizar en el DOM, (3) CSP que bloquea scripts inline. Las pruebas demuestran que el payload no se interpreta como markup ejecutable.

#### C. Montos en cero o negativos en transferencias y recargas
**Valores inválidos probados:** `0`, `-0.01`, `-1`, `-500`, `'0'`, `'-25'`, `'abc'`, `null`.

**Endpoints:**
- `POST /api/deuna/transferencia`
- `POST /api/deuna/recarga`

**Aserciones clave:**
- HTTP **400** con error de monto inválido/datos incompletos.
- **No** se consulta/modifica saldo (`findOne`/`updateOne` no llamados).
- **No** se registra transacción (`transacciones.insertOne` no llamado).

Esto evita corrupción de saldos, transferencias/recargas nulas o inversas.

---

## 4) Controles de seguridad ya presentes (contexto para la defensa)

- **Helmet** (`src/config/security.js`): CSP estricta, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `x-powered-by` deshabilitado.
- **CORS restrictivo** por `ALLOWED_ORIGINS` (default `http://localhost:3000`).
- **Sanitizador NoSQL** global (`noSqlSanitizer`): bloquea claves que empiezan con `$` o contienen `.` en `body/query/params`.
- **Rate limit** en endpoints financieros (`/api/deuna/transferencia`, `/api/deuna/recarga`).
- **Límite de body JSON** (`100kb`).

---

## 5) Comandos útiles para la demo en vivo

```bash
# 1) Auditoría de dependencias (producción)
npm audit --omit=dev

# 2) Pruebas de seguridad (las que se pidieron + base)
npm test -- tests/unit/security.test.js tests/unit/security_edge_cases.test.js

# 3) (Opcional) suite completa
npm run lint
npm test -- --coverage

# 4) Levantar servidor para ZAP/manual
DB_NAME=deuna_test_db ENABLE_RATE_LIMIT=false PORT=3000 npm start

# 5) ZAP quick scan (macOS)
mkdir -p out/capturas
/Applications/ZAP.app/Contents/Java/zap.sh -cmd \
  -quickurl http://localhost:3000 \
  -quickout "$(pwd)/out/zap-report.html" \
  -quickprogress
```

---

## 6) Preguntas difíciles y respuestas cortas

- **¿Por qué hay una alerta High si dijiste que está mitigado?** Es Spring4Shell, firma para Spring/Java; nuestra app es Node.js/Express. Además el request con `.` es rechazado por el sanitizador con 400. Es un falso positivo no explotable en este stack.
- **¿Por qué desactivaste el rate limit en el escaneo?** Para que ZAP pueda completar el active scan sin recibir 429 masivos (ruido). El rate limit sí está implementado y probado en `tests/unit/security.test.js` (se puede demostrar con `ENABLE_RATE_LIMIT=true`).
- **¿Por qué aceptar el XSS en la API y no rechazarlo?** La API maneja JSON; lo crítico es que no se ejecute en el cliente. Se defiende con escape en render + CSP estricta. (Además se valida tipo/formato de campos; el payload no rompe el DOM.)
- **¿Por qué actualizar mongodb y no solo `npm audit fix`?** Se probó `mongodb@latest` (7.10.1) para eliminar la vulnerabilidad de forma directa y se validó con pruebas; se conservó porque no hubo regresiones.
- **¿Qué pasa si un monto es `"0"` (string)?** Se rechaza. La validación exige monto numérico positivo (`> 0`), evitando bypass por tipo.

---

## 7) Checklist de entrega (cumplimiento)

- [x] `mongodb` actualizado a latest (`^7.10.1`) y `npm audit --omit=dev` sin vulnerabilidades.
- [x] Cambio conservado (no se revirtió) porque las pruebas pasaron.
- [x] Escaneo OWASP ZAP ejecutado sobre servidor local (sitio + API).
- [x] Capturas guardadas en `out/capturas/` (incluye resumen ZAP y cabeceras).
- [x] 0 alertas Medium; High documentada como falso positivo no aplicable/bloqueado.
- [x] `tests/unit/security_edge_cases.test.js` creado con NoSQL anidado, XSS en nombre/alias y montos 0/negativos.
- [x] Pruebas de seguridad en verde (37/37).
