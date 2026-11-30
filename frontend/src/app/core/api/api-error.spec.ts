import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { invalidSymbolError, parseRetryAfter, toErrorView } from './api-error';

const httpError = (status: number, error: unknown = null, headers?: Record<string, string>) =>
  new HttpErrorResponse({ status, error, headers: new HttpHeaders(headers) });

describe('toErrorView', () => {
  it('uses the backend problem detail for 404 and is not retryable', () => {
    const view = toErrorView(httpError(404, { detail: 'No market data found for symbol "X".' }));
    expect(view).toMatchObject({
      title: 'Symbol not found',
      message: 'No market data found for symbol "X".',
      retryable: false,
    });
    expect(view.hint).toContain('BRK-B');
  });

  it('treats 400 as bad input: not retryable, with a hint', () => {
    const view = toErrorView(httpError(400));
    expect(view.retryable).toBe(false);
    expect(view.hint).toBeDefined();
  });

  it('reads Retry-After for 429', () => {
    const view = toErrorView(httpError(429, null, { 'Retry-After': '42' }));
    expect(view).toMatchObject({
      title: 'Too many requests',
      retryable: true,
      retryAfterSeconds: 42,
    });
  });

  it('distinguishes a client timeout from being offline', () => {
    const timeout = toErrorView(
      new HttpErrorResponse({ status: 0, error: new DOMException('t', 'TimeoutError') }),
    );
    const offline = toErrorView(httpError(0, new ProgressEvent('error')));
    expect(timeout.title).toBe('Request timed out');
    expect(offline.title).toBe('Unable to reach the server');
    expect(timeout.retryable && offline.retryable).toBe(true);
  });

  it.each([
    [502, 'Market data unavailable'],
    [503, 'Market data unavailable'],
    [504, 'Request timed out'],
    [500, 'Something went wrong'],
  ])('maps HTTP %i to a retryable "%s"', (status, title) => {
    expect(toErrorView(httpError(status))).toMatchObject({ title, retryable: true });
  });

  it('never leaks a 500 body, and ignores non-JSON proxy bodies', () => {
    expect(JSON.stringify(toErrorView(httpError(500, { detail: 'stack trace' })))).not.toContain(
      'stack',
    );
    expect(toErrorView(httpError(404, '<html>nginx</html>')).message).toBe(
      'No market data was found for that symbol.',
    );
  });

  it('handles non-HTTP errors', () => {
    expect(toErrorView(new Error('boom'))).toMatchObject({ title: 'Something went wrong' });
  });

  it('builds a non-retryable view for client-side validation', () => {
    expect(invalidSymbolError('bad')).toMatchObject({ message: 'bad', retryable: false });
  });
});

describe('error categories', () => {
  it.each([[400], [404]])('HTTP %i is an input error', (status) => {
    expect(toErrorView(httpError(status)).category).toBe('input');
  });

  it.each([[0], [429], [500], [502], [503], [504]])('HTTP %i is a request error', (status) => {
    expect(toErrorView(httpError(status)).category).toBe('request');
  });

  it('client-side validation is an input error', () => {
    expect(invalidSymbolError('bad').category).toBe('input');
  });
});

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');

  it.each([
    ['30', 30],
    ['1.2', 2],
    ['Mon, 30 Nov 2026 12:00:10 GMT', 10],
  ])('parses %j as %i seconds', (value, expected) => {
    expect(parseRetryAfter(value, now)).toBe(expected);
  });

  it.each([[null], [''], ['0'], ['-5'], ['soon'], ['Mon, 30 Nov 2026 11:00:00 GMT']])(
    'returns undefined for %j',
    (value) => {
      expect(parseRetryAfter(value, now)).toBeUndefined();
    },
  );
});
