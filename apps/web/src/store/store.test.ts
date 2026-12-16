import { appReady } from './app-slice';
import { makeStore } from './store';

describe('makeStore', () => {
  it('starts with the default state', () => {
    expect(makeStore().getState()).toEqual({ app: { ready: false } });
  });

  it('accepts a preloaded state', () => {
    expect(makeStore({ app: { ready: true } }).getState().app.ready).toBe(true);
  });

  it('marks the app ready', () => {
    const store = makeStore();
    store.dispatch(appReady());
    expect(store.getState().app.ready).toBe(true);
  });
});
