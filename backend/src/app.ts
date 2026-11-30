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
import type { IntradaySummaryService } from './services/intraday-summary.service.js';

export interface AppDependencies {
  readonly config: Pick<AppConfig, 'CORS_ORIGINS' | 'RATE_LIMIT_PER_MINUTE'>;
  readonly logger: Logger;
  readonly intradaySummaryService: IntradaySummaryService;
}

/** Builds the Express app. All collaborators are injected, so tests can pass fakes. */
export function createApp({ config, logger, intradaySummaryService }: AppDependencies): Express {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGINS }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: config.RATE_LIMIT_PER_MINUTE,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) =>
        sendProblem(res, {
          type: 'about:blank',
          title: 'Too Many Requests',
          status: 429,
          detail: 'Rate limit exceeded. Please slow down.',
        }),
    }),
  );
  app.use('/api/stocks', createStocksRouter(intradaySummaryService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
