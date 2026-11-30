import type { DailySummary, IntradaySeries } from '../domain/market-data.js';

const PRICE_DECIMALS = 4;

/**
 * Groups intraday bars into trading days and summarizes each day.
 *
 * - Days are bucketed in the *exchange's* timezone, not UTC; otherwise late
 *   sessions (e.g. US after 19:00 EST) or Asian sessions land on the wrong date.
 * - lowAverage / highAverage are the mean of the bars' lows / highs.
 * - volume is the sum of the bars' volumes.
 *
 * Pure function: no I/O, trivially unit-testable.
 */
export function aggregateDaily(series: IntradaySeries): DailySummary[] {
  const toDay = dayFormatter(series.exchangeTimezone);
  const buckets = new Map<string, { lowSum: number; highSum: number; count: number; volume: number }>();

  for (const bar of series.bars) {
    const day = toDay(bar.timestamp);
    const bucket = buckets.get(day) ?? { lowSum: 0, highSum: 0, count: 0, volume: 0 };
    bucket.lowSum += bar.low;
    bucket.highSum += bar.high;
    bucket.count += 1;
    bucket.volume += bar.volume;
    buckets.set(day, bucket);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, b]) => ({
      day,
      lowAverage: round(b.lowSum / b.count, PRICE_DECIMALS),
      highAverage: round(b.highSum / b.count, PRICE_DECIMALS),
      volume: b.volume,
    }));
}

/** Returns a function mapping an epoch-ms timestamp to YYYY-MM-DD in `timeZone`. */
function dayFormatter(timeZone: string): (epochMs: number) => string {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (epochMs) => {
    const parts = Object.fromEntries(
      format.formatToParts(epochMs).map(({ type, value }) => [type, value]),
    );
    return `${parts['year']}-${parts['month']}-${parts['day']}`;
  };
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
