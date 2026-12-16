import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { HealthResponse } from '@checkout/contracts';
import { fetchHealth } from '../api/health';
import type { FetchFn } from '../api/health';

export type ThunkDeps = { fetch: FetchFn; apiBaseUrl: string };

export type AppState = { ready: boolean; api: 'unknown' | 'up' | 'down' };

const initialState: AppState = { ready: false, api: 'unknown' };

export const checkApiHealth = createAsyncThunk<HealthResponse, void, { extra: ThunkDeps }>(
  'app/checkApiHealth',
  (_arg, { extra }) => fetchHealth(extra.fetch, extra.apiBaseUrl),
);

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    appReady(state) {
      state.ready = true;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(checkApiHealth.fulfilled, (state) => {
        state.api = 'up';
      })
      .addCase(checkApiHealth.rejected, (state) => {
        state.api = 'down';
      });
  },
});

export const { appReady } = appSlice.actions;
export const appReducer = appSlice.reducer;
