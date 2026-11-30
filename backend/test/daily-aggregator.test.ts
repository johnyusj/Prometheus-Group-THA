import { describe, expect, it } from 'vitest';
import type { IntradayBar } from '../src/domain/market-data.js';
import { aggregateDaily } from '../src/services/daily-aggregator.js';

const bar = (iso: string, low: number, high: number, volume: number): IntradayBar => ({
  timestamp: Date.parse(iso),
  low,
  high,
  volume,
});

describe('aggregateDaily', () => {
  it('averages lows/highs and sums volume per day', () => {
    const result = aggregateDaily({
      symbol: 'TSLA',
      exchangeTimezone: 'America/New_York',
      bars: [
        bar('2026-11-02T14:30:00Z', 10, 12, 100),
        bar('2026-11-02T14:45:00Z', 11, 14, 200),
        bar('2026-11-03T14:30:00Z', 20, 21, 50),
      ],
    });

    expect(result).toEqual([
      { day: '2026-11-02', lowAverage: 10.5, highAverage: 13, volume: 300 },
      { day: '2026-11-03', lowAverage: 20, highAverage: 21, volume: 50 },
    ]);
  });

  it('rounds averages to 4 decimal places', () => {
    const [day] = aggregateDaily({
      symbol: 'X',
      exchangeTimezone: 'UTC',
      bars: [
        bar('2026-11-02T10:00:00Z', 1, 1, 1),
        bar('2026-11-02T10:15:00Z', 1, 1, 1),
        bar('2026-11-02T10:30:00Z', 2, 2.00005, 1),
      ],
    });
    expect(day?.lowAverage).toBe(1.3333);
    expect(day?.highAverage).toBe(1.3334);
  });

  it('groups by the exchange timezone, not UTC', () => {
    // 01:30 UTC on Nov 3 is still Nov 2 in New York, and 09:00 Nov 3 in Tokyo.
    const bars = [bar('2026-11-03T01:30:00Z', 1, 2, 10)];

    expect(aggregateDaily({ symbol: 'A', exchangeTimezone: 'America/New_York', bars })[0]?.day).toBe(
      '2026-11-02',
    );
    expect(aggregateDaily({ symbol: 'B', exchangeTimezone: 'Asia/Tokyo', bars })[0]?.day).toBe(
      '2026-11-03',
    );
  });

  it('returns days in ascending order regardless of input order', () => {
    const result = aggregateDaily({
      symbol: 'X',
      exchangeTimezone: 'UTC',
      bars: [bar('2026-11-05T10:00:00Z', 1, 1, 1), bar('2026-11-01T10:00:00Z', 1, 1, 1)],
    });
    expect(result.map((d) => d.day)).toEqual(['2026-11-01', '2026-11-05']);
  });

  it('returns an empty array when there are no bars', () => {
    expect(aggregateDaily({ symbol: 'X', exchangeTimezone: 'UTC', bars: [] })).toEqual([]);
  });
});
