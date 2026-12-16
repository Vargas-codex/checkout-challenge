import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { App } from './App';
import { makeStore } from './store/store';

describe('App', () => {
  it('renders the heading and becomes ready', async () => {
    render(
      <Provider store={makeStore()}>
        <App />
      </Provider>,
    );
    expect(screen.getByRole('heading', { name: 'Checkout' })).toBeInTheDocument();
    expect(await screen.findByText('Listo')).toBeInTheDocument();
  });
});
