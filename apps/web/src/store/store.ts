import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { env } from '../config/env';
import { appReducer } from './app-slice';
import type { ThunkDeps } from './app-slice';

const rootReducer = combineReducers({ app: appReducer });

export type RootState = ReturnType<typeof rootReducer>;

export function makeStore(preloadedState?: Partial<RootState>, deps?: Partial<ThunkDeps>) {
  const extraArgument: ThunkDeps = {
    // Lazy lookup so jsdom without a global fetch does not crash at store creation.
    fetch: deps?.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    apiBaseUrl: deps?.apiBaseUrl ?? env.apiBaseUrl,
  };
  return configureStore({
    reducer: rootReducer,
    preloadedState,
    middleware: (getDefaultMiddleware) => getDefaultMiddleware({ thunk: { extraArgument } }),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
