import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { App } from './App';
import type { FetchFn } from './api/health';
import { makeStore } from './store/store';

function renderWith(fetchFn: FetchFn) {
  render(
    <Provider store={makeStore(undefined, { fetch: fetchFn, apiBaseUrl: 'http://x' })}>
      <App />
    </Provider>,
  );
}

describe('App', () => {
  it('renders the heading, becomes ready and shows the API as available', async () => {
    renderWith(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ status: 'ok', timestamp: '2026-01-01T00:00:00.000Z' }),
      } as Response),
    );
    expect(screen.getByRole('heading', { name: 'Checkout' })).toBeInTheDocument();
    expect(await screen.findByText('Listo')).toBeInTheDocument();
    expect(await screen.findByText('API: disponible')).toBeInTheDocument();
  });

  it('shows the API as unavailable when the call fails', async () => {
    renderWith(() => Promise.reject(new Error('network')));
    expect(await screen.findByText('API: no disponible')).toBeInTheDocument();
  });
});
