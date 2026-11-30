import { z } from 'zod';

/**
 * The subset of Yahoo's /v8/finance/chart response we rely on. Validating it at
 * the boundary means an unannounced upstream change fails loudly with a clear
 * error instead of producing silently wrong numbers.
 *
 * Note: Yahoo emits `null` for bars with no trades, so every series is nullable.
 */
const nullableNumberSeries = z.array(z.number().nullable());

const quoteSchema = z.object({
  low: nullableNumberSeries.optional(),
  high: nullableNumberSeries.optional(),
  volume: nullableNumberSeries.optional(),
});

const chartResultSchema = z.object({
  meta: z.object({
    symbol: z.string(),
    exchangeTimezoneName: z.string(),
  }),
  // Absent when the symbol exists but had no trades in the requested range.
  timestamp: z.array(z.number()).optional(),
  indicators: z.object({
    quote: z.array(quoteSchema),
  }),
});

export const yahooChartResponseSchema = z.object({
  chart: z.object({
    result: z.array(chartResultSchema).nullable(),
    error: z
      .object({
        code: z.string(),
        description: z.string(),
      })
      .nullable(),
  }),
});

export type YahooChartResponse = z.infer<typeof yahooChartResponseSchema>;
export type YahooChartResult = z.infer<typeof chartResultSchema>;
