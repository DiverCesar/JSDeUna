import { Router } from 'express';
import {
  createCuenta,
  deleteCuenta,
  getCuenta,
  listAllCuentas,
  updateCuenta
} from '../services/cuentaService.js';

const router = Router();

router.get('/api/deuna/cuentas', async (_req, res) => {
  try {
    res.status(200).json(await listAllCuentas());
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get('/api/deuna/cuentas/:id', async (req, res) => {
  try {
    const cuenta = await getCuenta(req.params.id);
    if (!cuenta) {
      return res.status(404).json({ ok: false, error: 'Cuenta no encontrada' });
    }
    res.status(200).json(cuenta);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.post('/api/deuna/cuentas', async (req, res) => {
  try {
    const result = await createCuenta(req.body);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.put('/api/deuna/cuentas/:id', async (req, res) => {
  try {
    const result = await updateCuenta(req.params.id, req.body);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.delete('/api/deuna/cuentas/:id', async (req, res) => {
  try {
    const result = await deleteCuenta(req.params.id);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

export default router;
