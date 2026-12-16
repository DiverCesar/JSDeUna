import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { applySecurityMiddlewares } from './config/security.js';
import clienteRoutes from './routes/clienteRoutes.js';
import cuentaRoutes from './routes/cuentaRoutes.js';
import deunaRoutes from './routes/deunaRoutes.js';
import tarjetaRoutes from './routes/tarjetaRoutes.js';
import transaccionRoutes from './routes/transaccionRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

export function createApp(options = {}) {
  const app = express();

  applySecurityMiddlewares(app, options);

  app.use(clienteRoutes);
  app.use(cuentaRoutes);
  app.use(tarjetaRoutes);
  app.use(transaccionRoutes);
  app.use(deunaRoutes);

  app.use(express.static(publicDir));

  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  return app;
}

const app = createApp();

export { app };
export default app;
