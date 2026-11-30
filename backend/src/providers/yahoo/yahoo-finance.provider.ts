import {
  SymbolNotFoundError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from '../../domain/errors.js';
import type { IntradayBar, IntradaySeries } from '../../domain/market-data.js';
import type { IntradayQuery, MarketDataProvider } from '../market-data-provider.js';
import { type YahooChartResult, yahooChartResponseSchema } from './yahoo-chart.schema.js';

export interface YahooFinanceProviderOptions {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  /** Yahoo rejects requests without a browser-like User-Agent (HTTP 429). */
  readonly userAgent: string;
  /** Injectable for tests; defaults to the global fetch. */
  readonly fetchFn?: typeof fetch;
}

export class YahooFinanceProvider implements MarketDataProvider {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: YahooFinanceProviderOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async getIntradaySeries(query: IntradayQuery): Promise<IntradaySeries> {
    const response = await this.request(query);
    const body: unknown = await response.json().catch(() => undefined);
    const parsed = yahooChartResponseSchema.safeParse(body);

    // Yahoo answers unknown symbols with HTTP 404 and a "Not Found" error body.
    if (response.status === 404 || (parsed.success && parsed.data.chart.error?.code === 'Not Found')) {
      throw new SymbolNotFoundError(query.symbol);
    }
    if (!response.ok) {
      throw new UpstreamUnavailableError(`Yahoo Finance responded with HTTP ${response.status}.`);
    }
    if (!parsed.success) {
      throw new UpstreamUnavailableError('Yahoo Finance returned an unexpected response shape.', {
        cause: parsed.error,
      });
    }

    const result = parsed.data.chart.result?.[0];
    if (!result) {
      throw new SymbolNotFoundError(query.symbol);
    }
    return toIntradaySeries(result);
  }

  private async request({ symbol, interval, range }: IntradayQuery): Promise<Response> {
    const url = new URL(`${this.options.baseUrl}/${encodeURIComponent(symbol)}`);
    url.searchParams.set('interval', interval);
    url.searchParams.set('range', range);
    url.searchParams.set('includePrePost', 'false');

    try {
      return await this.fetchFn(url, {
        headers: { 'User-Agent': this.options.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new UpstreamTimeoutError(
          `Yahoo Finance did not respond within ${this.options.timeoutMs} ms.`,
          { cause: error },
        );
      }
      throw new UpstreamUnavailableError('Could not reach Yahoo Finance.', { cause: error });
    }
  }
}

/** Zips Yahoo's column-oriented arrays into bars, dropping bars with missing prices. */
function toIntradaySeries(result: YahooChartResult): IntradaySeries {
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators.quote[0];
  const bars: IntradayBar[] = [];

  timestamps.forEach((epochSeconds, i) => {
    const low = quote?.low?.[i];
    const high = quote?.high?.[i];
    if (low == null || high == null) {
      return;
    }
    bars.push({
      timestamp: epochSeconds * 1000,
      low,
      high,
      volume: quote?.volume?.[i] ?? 0,
    });
  });

  return {
    symbol: result.meta.symbol,
    exchangeTimezone: result.meta.exchangeTimezoneName,
    bars,
  };
}
