import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { TtlCache } from './lib/ttl-cache.js';
import { CachingMarketDataProvider } from './providers/caching-market-data-provider.js';
import type { MarketDataProvider } from './providers/market-data-provider.js';
import { YahooFinanceProvider } from './providers/yahoo/yahoo-finance.provider.js';
import { IntradaySummaryService } from './services/intraday-summary.service.js';

// Composition root: the only place that knows about concrete implementations.
const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

let provider: MarketDataProvider = new YahooFinanceProvider({
  baseUrl: config.YAHOO_BASE_URL,
  timeoutMs: config.UPSTREAM_TIMEOUT_MS,
  userAgent: config.YAHOO_USER_AGENT,
});
if (config.CACHE_TTL_SECONDS > 0) {
  provider = new CachingMarketDataProvider(provider, new TtlCache(config.CACHE_TTL_SECONDS * 1000));
}

const app = createApp({
  config,
  logger,
  intradaySummaryService: new IntradaySummaryService(provider),
});

const server = app.listen(config.PORT, () => {
  logger.info(`API listening on http://localhost:${config.PORT}`);
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'Shutting down');
  server.close((error) => {
    if (error) logger.error({ err: error }, 'Error during shutdown');
    process.exit(error ? 1 : 0);
  });
  // Don't hang forever on keep-alive connections.
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
