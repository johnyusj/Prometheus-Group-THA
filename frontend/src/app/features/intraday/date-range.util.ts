import type { DailySummary } from '../../core/models/daily-summary';

/**
 * Keeps days within [from, to] (inclusive). Empty bounds are open-ended.
 * ISO dates (YYYY-MM-DD) compare correctly as strings.
 */
export function filterByDateRange(
  days: readonly DailySummary[],
  from: string,
  to: string,
): DailySummary[] {
  return days.filter((d) => (!from || d.day >= from) && (!to || d.day <= to));
}
