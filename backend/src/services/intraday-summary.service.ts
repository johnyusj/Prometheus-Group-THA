import type { DailySummary } from '../domain/market-data.js';
import type { MarketDataProvider } from '../providers/market-data-provider.js';
import { aggregateDaily } from './daily-aggregator.js';

/** Application use case: "daily summaries of the last month of 15-minute bars". */
export class IntradaySummaryService {
  constructor(private readonly provider: MarketDataProvider) {}

  async getDailySummaries(symbol: string): Promise<DailySummary[]> {
    const series = await this.provider.getIntradaySeries({
      symbol,
      interval: '15m',
      range: '1mo',
    });
    return aggregateDaily(series);
  }
}
