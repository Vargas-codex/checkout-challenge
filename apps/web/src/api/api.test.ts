import { fetchHealth } from './health';
import type { FetchFn } from './health';
import { parseApiError } from './parse-api-error';

function fakeFetch(status: number, body: unknown): FetchFn {
  return () =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    } as Response);
}

describe('contracts consumption (web)', () => {
  describe('parseApiError', () => {
    it('parses a valid envelope', () => {
      const body = { error: { code: 'NOT_FOUND', message: 'nope', requestId: 'r1' } };
      expect(parseApiError(404, body)).toEqual({
        code: 'NOT_FOUND',
        message: 'nope',
        requestId: 'r1',
        status: 404,
      });
    });

    it('falls back on a garbage body', () => {
      expect(parseApiError(500, 'oops')).toEqual({
        code: 'INTERNAL_ERROR',
        message: 'Unexpected response',
        status: 500,
      });
    });
  });

  describe('fetchHealth', () => {
    const timestamp = '2026-01-01T00:00:00.000Z';

    it('returns the parsed health response', async () => {
      const res = await fetchHealth(fakeFetch(200, { status: 'ok', timestamp }), 'http://x');
      expect(res).toEqual({ status: 'ok', timestamp });
    });

    it('rejects an invalid 200 body', async () => {
      await expect(
        fetchHealth(fakeFetch(200, { status: 'nope' }), 'http://x'),
      ).rejects.toBeDefined();
    });

    it('rejects a 503 envelope with its code', async () => {
      const body = { error: { code: 'INTERNAL_ERROR', message: 'down', requestId: 'r' } };
      await expect(fetchHealth(fakeFetch(503, body), 'http://x')).rejects.toMatchObject({
        code: 'INTERNAL_ERROR',
        status: 503,
      });
    });

    it('rejects when the error body is not JSON', async () => {
      const fetchFn: FetchFn = () =>
        Promise.resolve({
          ok: false,
          status: 502,
          json: () => Promise.reject(new Error('bad json')),
        } as Response);
      await expect(fetchHealth(fetchFn, 'http://x')).rejects.toMatchObject({ status: 502 });
    });
  });
});
