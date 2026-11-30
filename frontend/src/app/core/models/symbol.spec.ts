import { isValidSearchQuery, normalizeSymbol } from './symbol';

describe('normalizeSymbol', () => {
  it.each([
    ['tsla', 'TSLA'],
    ['  brk-b ', 'BRK-B'],
    ['^gspc', '^GSPC'],
    ['eurusd=x', 'EURUSD=X'],
    ['7203.t', '7203.T'],
  ])('accepts %j as %j', (raw, expected) => {
    expect(normalizeSymbol(raw)).toBe(expected);
  });

  it.each([[''], ['   '], ['bad sym'], ['<script>'], ['X'.repeat(21)]])('rejects %j', (raw) => {
    expect(normalizeSymbol(raw)).toBeNull();
  });
});

describe('isValidSearchQuery', () => {
  it.each([['TS'], ['tesla'], ['Berkshire Hathaway'], ['AT&T'], ['^gsp'], ['Nestlé']])(
    'accepts %j',
    (q) => expect(isValidSearchQuery(q)).toBe(true),
  );

  it.each([[''], ['$TSLA'], ['<script>'], ['x'.repeat(51)]])('rejects %j', (q) =>
    expect(isValidSearchQuery(q)).toBe(false),
  );
});
