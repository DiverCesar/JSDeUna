import { Router } from 'express';
import { parsePaginationParams } from '../lib/logic.js';
import {
  createTarjeta,
  deleteTarjeta,
  getTarjeta,
  getTarjetasPaginated,
  listAllTarjetas,
  updateTarjeta
} from '../services/tarjetaService.js';

const router = Router();

router.get('/api/deuna/tarjetas', async (req, res) => {
  try {
    if (req.query.all === 'true') {
      const data = await listAllTarjetas();
      return res.status(200).json(data);
    }

    const pagination = parsePaginationParams(req.query);
    if (pagination.error) {
      return res.status(400).json({ ok: false, error: pagination.error });
    }

    const data = await getTarjetasPaginated(pagination);
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get('/api/deuna/tarjetas/:id', async (req, res) => {
  try {
    const tarjeta = await getTarjeta(req.params.id);
    if (!tarjeta) {
      return res.status(404).json({ ok: false, error: 'Tarjeta no encontrada' });
    }
    res.status(200).json(tarjeta);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.post('/api/deuna/tarjetas', async (req, res) => {
  try {
    const result = await createTarjeta(req.body);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.put('/api/deuna/tarjetas/:id', async (req, res) => {
  try {
    const result = await updateTarjeta(req.params.id, req.body);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.delete('/api/deuna/tarjetas/:id', async (req, res) => {
  try {
    const result = await deleteTarjeta(req.params.id);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

export default router;
