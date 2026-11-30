import { Router } from 'express';
import type { SymbolSearchService } from '../../services/symbol-search.service.js';

export function createSymbolsRouter(service: SymbolSearchService): Router {
  const router = Router();

  /** GET /api/symbols/search?q=TS → SymbolMatch[] (at most 8) */
  router.get('/search', async (req, res) => {
    const query = typeof req.query['q'] === 'string' ? req.query['q'] : '';
    res.json(await service.search(query));
  });

  return router;
}
