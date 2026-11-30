import { Router } from 'express';
import { parseSymbol } from '../../domain/symbol.js';
import type { IntradaySummaryService } from '../../services/intraday-summary.service.js';

export function createStocksRouter(service: IntradaySummaryService): Router {
  const router = Router();

  /** GET /api/stocks/:symbol/intraday → DailySummary[] (last month, grouped by day) */
  router.get('/:symbol/intraday', async (req, res) => {
    const symbol = parseSymbol(req.params.symbol);
    const summaries = await service.getDailySummaries(symbol);
    res.json(summaries);
  });

  return router;
}
