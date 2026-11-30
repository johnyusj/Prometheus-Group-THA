import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { TtlCache } from './lib/ttl-cache.js';
import { CachingMarketDataProvider } from './providers/caching-market-data-provider.js';
import { CachingSymbolSearchProvider } from './providers/caching-symbol-search-provider.js';
import type { MarketDataProvider } from './providers/market-data-provider.js';
import type { SymbolSearchProvider } from './providers/symbol-search-provider.js';
import { YahooFinanceProvider } from './providers/yahoo/yahoo-finance.provider.js';
import { YahooHttpClient } from './providers/yahoo/yahoo-http-client.js';
import { YahooSymbolSearchProvider } from './providers/yahoo/yahoo-symbol-search.provider.js';
import { IntradaySummaryService } from './services/intraday-summary.service.js';
import { SymbolSearchService } from './services/symbol-search.service.js';

// Composition root: the only place that knows about concrete implementations.
const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);

const yahoo = new YahooHttpClient({
  baseUrl: config.YAHOO_BASE_URL,
  timeoutMs: config.UPSTREAM_TIMEOUT_MS,
  userAgent: config.YAHOO_USER_AGENT,
});

let marketData: MarketDataProvider = new YahooFinanceProvider(yahoo);
if (config.CACHE_TTL_SECONDS > 0) {
  marketData = new CachingMarketDataProvider(marketData, new TtlCache(config.CACHE_TTL_SECONDS * 1000));
}

let symbolSearch: SymbolSearchProvider = new YahooSymbolSearchProvider(yahoo);
if (config.SEARCH_CACHE_TTL_SECONDS > 0) {
  symbolSearch = new CachingSymbolSearchProvider(
    symbolSearch,
    new TtlCache(config.SEARCH_CACHE_TTL_SECONDS * 1000, 2000),
  );
}

const app = createApp({
  config,
  logger,
  intradaySummaryService: new IntradaySummaryService(marketData),
  symbolSearchService: new SymbolSearchService(symbolSearch),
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
