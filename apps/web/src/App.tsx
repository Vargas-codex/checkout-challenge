import { useEffect } from 'react';
import { appReady, checkApiHealth } from './store/app-slice';
import { useAppDispatch, useAppSelector } from './store/hooks';
import './styles/tokens.css';

const API_LABEL = {
  unknown: 'API: comprobando',
  up: 'API: disponible',
  down: 'API: no disponible',
} as const;

export function App() {
  const dispatch = useAppDispatch();
  const ready = useAppSelector((state) => state.app.ready);
  const api = useAppSelector((state) => state.app.api);

  useEffect(() => {
    dispatch(appReady());
    void dispatch(checkApiHealth());
  }, [dispatch]);

  return (
    <main>
      <h1>Checkout</h1>
      <p>{ready ? 'Listo' : 'Cargando'}</p>
      <p>{API_LABEL[api]}</p>
    </main>
  );
}
