import { z } from 'zod';

/**
 * The subset of Yahoo's /v1/finance/search response we rely on. Quote entries
 * are heterogeneous (some are not tradable symbols), so every field is optional
 * and filtering happens in the adapter.
 */
export const yahooSearchResponseSchema = z.object({
  quotes: z.array(
    z.object({
      symbol: z.string().optional(),
      shortname: z.string().optional(),
      longname: z.string().optional(),
      exchDisp: z.string().optional(),
      typeDisp: z.string().optional(),
      isYahooFinance: z.boolean().optional(),
    }),
  ),
});
