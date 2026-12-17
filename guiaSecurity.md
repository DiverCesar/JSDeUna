# Guía de Pruebas de Seguridad (AppSec, Casos Borde y OWASP ZAP) — JSDeUna

Esta guía explica paso a paso cómo replicar en cualquier computador las validaciones de seguridad del proyecto **JSDeUna**: auditoría de dependencias, pruebas unitarias de seguridad/casos borde y escaneo con **OWASP ZAP** con evidencias en `out/capturas/`.

---

## 1. Requisitos previos

1. **Node.js 20+** y **npm** instalados.
2. **MongoDB** ejecutándose localmente en `mongodb://localhost:27017/`.
3. **OWASP ZAP** instalado (v2.16+ recomendado).
   - En macOS suele ubicarse en `/Applications/ZAP.app` (CLI en `/Applications/ZAP.app/Contents/Java/zap.sh`).
   - En Windows/Linux se abre desde **OWASP ZAP** (escritorio o `zap.sh` / `zap.bat`).
4. Variables de entorno listas en la raíz del repositorio:
   ```bash
   cp .env.example .env
   npm install
   ```

---

## 2. Auditoría de dependencias y driver `mongodb`

1. Verificar vulnerabilidades de producción:
   ```bash
   npm audit --omit=dev
   ```
   *(Con `mongodb@^6.1.0` se reporta 1 vulnerabilidad crítica en el driver por validación SRV / OIDC).*

2. Probar la actualización a la última versión del driver:
   ```bash
   npm install mongodb@latest
   npm audit --omit=dev
   ```

3. Confirmar que el código y las pruebas siguen funcionando sin rupturas:
   ```bash
   npm run lint
   npm test -- --coverage
   npm run test:e2e
   ```

4. **Si todas las pruebas pasan**: conservar la versión actualizada en `package.json` y `package-lock.json` (y guardar una captura de `npm audit --omit=dev` limpio).
5. **Si alguna prueba falla por incompatibilidad del driver**: revertir inmediatamente y documentar el error exacto:
   ```bash
   git checkout -- package.json package-lock.json
   npm install
   ```

---

## 3. Pruebas unitarias de seguridad y casos borde (Jest)

Las pruebas de seguridad viven en `tests/unit/`:
- `tests/unit/security.test.js`: valida cabeceras Helmet (`CSP`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, sin `X-Powered-By`), CORS (`ALLOWED_ORIGINS`), sanitizador NoSQL, rate limit y límite de body (`100kb`).
- `tests/unit/security_edge_cases.test.js`: valida casos borde y entradas maliciosas específicas:
  1. **Inyección NoSQL en objetos anidados y arreglos** (ej. `$ne`, `$gt`, `$where`, claves con `.` en niveles profundos de `body` y `query`).
  2. **Intentos de XSS en `nombre` y `alias`** (ej. `<script>`, `<img onerror=...>`, `javascript:`): verifica cómo responde la API y que el frontend (`escapeHtml` en `public/js/ui.js`) junto con la política **CSP** bloqueen la ejecución de scripts.
  3. **Montos en cero (`0`), negativos (`-10`) o inválidos** en `/api/deuna/transferencia` y `/api/deuna/recarga`: verifica rechazo HTTP `400` sin alterar saldos ni registrar transacciones confirmadas.

Para ejecutar solo las pruebas de seguridad:
```bash
npm test -- tests/unit/security.test.js tests/unit/security_edge_cases.test.js
```

Para correr toda la suite con cobertura:
```bash
npm test -- --coverage
```

---

## 4. Escaneo local con OWASP ZAP y guardado de capturas

### Paso 1: Levantar el servidor local en modo pruebas
Se recomienda apuntar a la base de pruebas `deuna_test_db` (para no ensuciar `deuna_db`) y desactivar el rate limit solo durante el escaneo activo para que ZAP no reciba falsos bloqueos `429`:

```bash
DB_NAME=deuna_test_db ENABLE_RATE_LIMIT=false PORT=3000 npm start
```

Comprobar que responda en `http://localhost:3000` (debe mostrar `Deuna API running on http://localhost:3000`).

> Nota: Si deseas también verificar el rate limit en acción, puedes repetir una prueba puntual con `ENABLE_RATE_LIMIT=true`.

### Paso 2: Ejecutar el escaneo en OWASP ZAP (modo visual para capturas)
1. Abrir **OWASP ZAP**.
2. Elegir **Automated Scan** (Escaneo automatizado).
3. En **URL to attack**, ingresar:
   ```text
   http://localhost:3000
   ```
4. Marcar **Use traditional spider** (y opcionalmente **Ajax Spider** para cubrir los módulos JS del frontend).
5. Hacer clic en **Attack** y esperar a que termine el Spider y el Active Scan (suele tomar 1–3 minutos en local).
6. Para que ZAP también pruebe los endpoints REST de la API (`POST`/`PUT`/`DELETE`), mientras ZAP escucha como proxy o desde **Manual Explore** puedes navegar por las 5 pestañas (`Operar`, `Clientes`, `Cuentas`, `Tarjetas`, `Transacciones`) y enviar un formulario (transferencia, cliente o cuenta), o lanzar **Active Scan** sobre el nodo `http://localhost:3000/api/deuna` en el árbol **Sites**.

### Paso 3: Qué revisar en la pestaña *Alerts*
Revisar la columna de severidad (**High**, **Medium**, **Low**, **Informational**):
- **Objetivo**: comprobar que **no existan alertas High ni Medium** en `http://localhost:3000` (o documentar si aparece alguna informativa/falso positivo).
- Verificar especialmente que ZAP reconozca como mitigadas:
  - `Content Security Policy (CSP) Header Not Set` -> mitigada (CSP estricta sin `unsafe-inline`).
  - `Missing Anti-clickjacking Header` -> mitigada (`X-Frame-Options: DENY` y `frame-ancestors 'none'`).
  - `X-Content-Type-Options Header Missing` -> mitigada (`nosniff`).
  - `Server Leaks Information via "X-Powered-By"` -> mitigada (deshabilitada en Express).

### Opción alternativa por línea de comandos (macOS)
Si quieres generar un reporte rápido desde terminal antes o después de la GUI:
```bash
mkdir -p out/capturas
/Applications/ZAP.app/Contents/Java/zap.sh -cmd \
  -quickurl http://localhost:3000 \
  -quickout "$(pwd)/out/zap-report.html" \
  -quickprogress
```
Luego abre `out/zap-report.html` en tu navegador para ver el resumen de alertas y tomar capturas si lo necesitas.

---

## 5. Organización de evidencias en `out/capturas/`

Crear la carpeta `out/capturas/` en la raíz del proyecto y guardar las capturas con nombres claros:

```text
out/
└── capturas/
    ├── 01_npm_audit_antes_despues.png
    ├── 02_jest_security_edge_cases.png
    ├── 03_zap_resumen_alertas.png
    ├── 04_zap_cabeceras_http_csp.png
    ├── 05_zap_active_scan_api.png
    └── 06_zap_reporte_html.png
```

### Checklist rápido antes de entregar
- [ ] `npm audit --omit=dev` sin vulnerabilidades críticas (o motivo técnico documentado si hubo rollback).
- [ ] `npm run lint` y `npm test -- --coverage` en verde al 100%.
- [ ] `npm run test:e2e` en verde.
- [ ] `tests/unit/security_edge_cases.test.js` ejecutado y pasando.
- [ ] Escaneo de OWASP ZAP ejecutado sobre `http://localhost:3000` sin alertas Medias/Altas sin mitigar.
- [ ] Todas las capturas guardadas en `out/capturas/`.
