import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { appReducer } from './app-slice';

const rootReducer = combineReducers({ app: appReducer });

export type RootState = ReturnType<typeof rootReducer>;

export function makeStore(preloadedState?: Partial<RootState>) {
  return configureStore({ reducer: rootReducer, preloadedState });
}

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
