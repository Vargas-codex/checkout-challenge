import type { FetchFn } from '../api/health';
import { appReady, checkApiHealth } from './app-slice';
import { makeStore } from './store';

const okFetch: FetchFn = () =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ status: 'ok', timestamp: '2026-01-01T00:00:00.000Z' }),
  } as Response);

const failFetch: FetchFn = () => Promise.reject(new Error('network'));

describe('makeStore', () => {
  it('starts with the default state', () => {
    expect(makeStore().getState()).toEqual({ app: { ready: false, api: 'unknown' } });
  });

  it('accepts a preloaded state', () => {
    expect(makeStore({ app: { ready: true, api: 'up' } }).getState().app.ready).toBe(true);
  });

  it('marks the app ready', () => {
    const store = makeStore();
    store.dispatch(appReady());
    expect(store.getState().app.ready).toBe(true);
  });

  it('uses the global fetch lazily by default', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = okFetch as typeof fetch;
    try {
      const store = makeStore();
      await store.dispatch(checkApiHealth());
      expect(store.getState().app.api).toBe('up');
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('checkApiHealth', () => {
  it('sets api up when the health call succeeds', async () => {
    const store = makeStore(undefined, { fetch: okFetch, apiBaseUrl: 'http://x' });
    await store.dispatch(checkApiHealth());
    expect(store.getState().app.api).toBe('up');
  });

  it('sets api down when the health call fails', async () => {
    const store = makeStore(undefined, { fetch: failFetch, apiBaseUrl: 'http://x' });
    await store.dispatch(checkApiHealth());
    expect(store.getState().app.api).toBe('down');
  });
});
