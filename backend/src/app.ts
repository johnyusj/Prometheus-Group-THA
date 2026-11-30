import cors from 'cors';
import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { AppConfig } from './config/env.js';
import { errorHandler, notFoundHandler } from './http/middleware/error-handler.js';
import { sendProblem } from './http/problem.js';
import { createStocksRouter } from './http/routes/stocks.routes.js';
import { createSymbolsRouter } from './http/routes/symbols.routes.js';
import type { IntradaySummaryService } from './services/intraday-summary.service.js';
import type { SymbolSearchService } from './services/symbol-search.service.js';

export interface AppDependencies {
  readonly config: Pick<
    AppConfig,
    'CORS_ORIGINS' | 'RATE_LIMIT_PER_MINUTE' | 'SEARCH_RATE_LIMIT_PER_MINUTE' | 'TRUST_PROXY'
  >;
  readonly logger: Logger;
  readonly intradaySummaryService: IntradaySummaryService;
  readonly symbolSearchService: SymbolSearchService;
}

/** Builds the Express app. All collaborators are injected, so tests can pass fakes. */
export function createApp({
  config,
  logger,
  intradaySummaryService,
  symbolSearchService,
}: AppDependencies): Express {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);

  app.use(pinoHttp({ logger }));
  app.use(helmet());
  // Expose rate-limit headers so cross-origin clients (e.g. `ng serve` without the proxy)
  // can tell users how long to wait.
  app.use(cors({ origin: config.CORS_ORIGINS, exposedHeaders: ['Retry-After', 'RateLimit'] }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Separate budgets: autocomplete fires on every typing pause and must not use up
  // the quota for actual data requests.
  app.use(
    '/api/stocks',
    perMinuteLimit('stocks', config.RATE_LIMIT_PER_MINUTE),
    createStocksRouter(intradaySummaryService),
  );
  app.use(
    '/api/symbols',
    perMinuteLimit('symbols', config.SEARCH_RATE_LIMIT_PER_MINUTE),
    createSymbolsRouter(symbolSearchService),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/** Per-client fixed-window limiter. Sets `Retry-After` and `RateLimit` headers on responses. */
function perMinuteLimit(name: string, limit: number) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    identifier: name,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      sendProblem(res, {
        type: 'about:blank',
        title: 'Too Many Requests',
        status: 429,
        detail: 'Rate limit exceeded. Please slow down.',
      }),
  });
}
