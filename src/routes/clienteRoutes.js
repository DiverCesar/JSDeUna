import { Router } from 'express';
import { parsePaginationParams } from '../lib/logic.js';
import {
  createCliente,
  deleteCliente,
  getCliente,
  getClientesPaginated,
  listAllClientes,
  updateCliente
} from '../services/clienteService.js';

const router = Router();

router.get('/api/deuna/clientes', async (req, res) => {
  try {
    if (req.query.all === 'true') {
      const data = await listAllClientes();
      return res.status(200).json(data);
    }

    const pagination = parsePaginationParams(req.query);
    if (pagination.error) {
      return res.status(400).json({ ok: false, error: pagination.error });
    }

    const data = await getClientesPaginated(pagination);
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.get('/api/deuna/clientes/:id', async (req, res) => {
  try {
    const cliente = await getCliente(req.params.id);
    if (!cliente) {
      return res.status(404).json({ ok: false, error: 'Cliente no encontrado' });
    }
    res.status(200).json(cliente);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.post('/api/deuna/clientes', async (req, res) => {
  try {
    const result = await createCliente(req.body);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.put('/api/deuna/clientes/:id', async (req, res) => {
  try {
    const result = await updateCliente(req.params.id, req.body);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

router.delete('/api/deuna/clientes/:id', async (req, res) => {
  try {
    const result = await deleteCliente(req.params.id);
    res.status(result.status).json(result);
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

export default router;
