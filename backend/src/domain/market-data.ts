/** A single intraday OHLCV bar, already normalized (no null fields). */
export interface IntradayBar {
  /** Bar open time, epoch milliseconds (UTC). */
  readonly timestamp: number;
  readonly low: number;
  readonly high: number;
  readonly volume: number;
}

/** Intraday bars for one symbol, plus the context needed to interpret them. */
export interface IntradaySeries {
  readonly symbol: string;
  /** IANA timezone of the listing exchange, e.g. "America/New_York". */
  readonly exchangeTimezone: string;
  readonly bars: readonly IntradayBar[];
}

/** Aggregated view of one trading day — this is the public API contract. */
export interface DailySummary {
  /** Trading day in the exchange's local timezone, formatted YYYY-MM-DD. */
  readonly day: string;
  readonly lowAverage: number;
  readonly highAverage: number;
  readonly volume: number;
}
