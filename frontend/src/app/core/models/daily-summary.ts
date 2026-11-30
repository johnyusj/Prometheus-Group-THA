/** One trading day's summary, as returned by GET /api/stocks/:symbol/intraday. */
export interface DailySummary {
  /** Trading day in the exchange's timezone, YYYY-MM-DD. */
  readonly day: string;
  readonly lowAverage: number;
  readonly highAverage: number;
  readonly volume: number;
}
