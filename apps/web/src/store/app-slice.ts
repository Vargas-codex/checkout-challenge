import { createSlice } from '@reduxjs/toolkit';

export type AppState = { ready: boolean };

const initialState: AppState = { ready: false };

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    appReady(state) {
      state.ready = true;
    },
  },
});

export const { appReady } = appSlice.actions;
export const appReducer = appSlice.reducer;
