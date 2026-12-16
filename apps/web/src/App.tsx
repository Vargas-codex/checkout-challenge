import { useEffect } from 'react';
import { appReady } from './store/app-slice';
import { useAppDispatch, useAppSelector } from './store/hooks';
import './styles/tokens.css';

export function App() {
  const dispatch = useAppDispatch();
  const ready = useAppSelector((state) => state.app.ready);

  useEffect(() => {
    dispatch(appReady());
  }, [dispatch]);

  return (
    <main>
      <h1>Checkout</h1>
      <p>{ready ? 'Listo' : 'Cargando'}</p>
    </main>
  );
}
