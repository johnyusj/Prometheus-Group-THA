import type { DailySummary } from '../../core/models/daily-summary';
import { filterByDateRange } from './date-range.util';

const day = (d: string): DailySummary => ({ day: d, lowAverage: 1, highAverage: 2, volume: 3 });
const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'].map(day);

describe('filterByDateRange', () => {
  it('keeps days within the inclusive range', () => {
    expect(filterByDateRange(days, '2026-11-03', '2026-11-04').map((d) => d.day)).toEqual([
      '2026-11-03',
      '2026-11-04',
    ]);
  });

  it('treats empty bounds as open-ended', () => {
    expect(filterByDateRange(days, '', '')).toHaveLength(4);
    expect(filterByDateRange(days, '2026-11-05', '')).toHaveLength(1);
    expect(filterByDateRange(days, '', '2026-11-02')).toHaveLength(1);
  });

  it('returns nothing for an inverted range', () => {
    expect(filterByDateRange(days, '2026-11-05', '2026-11-02')).toEqual([]);
  });
});
