import { z } from 'zod';
import { InvalidSymbolError } from './errors.js';

/**
 * Accepts the ticker formats Yahoo uses: equities (TSLA), share classes (BRK.B),
 * crypto/FX pairs (BTC-USD, EURUSD=X) and indices (^GSPC).
 */
const symbolSchema = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9.\-=^]+$/)
  .transform((s) => s.toUpperCase());

/** Validates and normalizes a user-supplied ticker symbol. */
export function parseSymbol(raw: string): string {
  const result = symbolSchema.safeParse(raw);
  if (!result.success) {
    throw new InvalidSymbolError(raw);
  }
  return result.data;
}
