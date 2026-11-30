import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:4200')
    .transform((value) => value.split(',').map((o) => o.trim()).filter(Boolean)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  YAHOO_BASE_URL: z.url().default('https://query1.finance.yahoo.com'),
  YAHOO_USER_AGENT: z
    .string()
    .min(1)
    .default('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'),
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  CACHE_TTL_SECONDS: z.coerce.number().int().nonnegative().default(60),
  SEARCH_CACHE_TTL_SECONDS: z.coerce.number().int().nonnegative().default(3600),
  /** Max intraday-data requests per client per minute. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  /** Max symbol-search (autocomplete) requests per client per minute; a separate budget. */
  SEARCH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
  /**
   * Number of reverse proxies in front of the API (e.g. 1 behind the frontend's nginx).
   * Lets Express derive the real client IP from X-Forwarded-For, which the rate
   * limiter keys on. Keep 0 when the API is exposed directly, or clients could spoof it.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

export type AppConfig = z.infer<typeof envSchema>;

/** Parses and validates configuration; fails fast at startup on bad values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
