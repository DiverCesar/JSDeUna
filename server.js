import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import clienteRoutes from './src/routes/clienteRoutes.js';
import cuentaRoutes from './src/routes/cuentaRoutes.js';
import deunaRoutes from './src/routes/deunaRoutes.js';
import tarjetaRoutes from './src/routes/tarjetaRoutes.js';
import transaccionRoutes from './src/routes/transaccionRoutes.js';
import { connectToDatabase, seedDatabase } from './src/db/index.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
const port = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(clienteRoutes);
app.use(cuentaRoutes);
app.use(tarjetaRoutes);
app.use(transaccionRoutes);
app.use(deunaRoutes);
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (process.env.NODE_ENV !== 'test') {
  try {
    await connectToDatabase();
    await seedDatabase();
    app.listen(port, () => {
      console.log(`Deuna API running on http://localhost:${port}`);
    });
  } catch (error) {
    console.error('Failed to start app:', error.message);
    process.exit(1);
  }
}

export { app };
export default app;
