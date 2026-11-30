import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:4200')
    .transform((value) => value.split(',').map((o) => o.trim()).filter(Boolean)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  YAHOO_BASE_URL: z.url().default('https://query1.finance.yahoo.com/v8/finance/chart'),
  YAHOO_USER_AGENT: z
    .string()
    .min(1)
    .default('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'),
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  CACHE_TTL_SECONDS: z.coerce.number().int().nonnegative().default(60),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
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
