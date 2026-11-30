import { pino, type Logger } from 'pino';

/** Structured JSON logs; pipe through `pino-pretty` for human-readable output in dev. */
export function createLogger(level: string): Logger {
  return pino({ level });
}
