import StationBoard from './pages/StationBoard';

import { useState } from 'react';
import OrderCreation from './pages/OrderCreation';
import KitchenDisplay from './pages/KitchenDisplay';

export default function App() {
  const [screen, setScreen] = useState<'orders' | 'kitchen'>(
    new URLSearchParams(window.location.search).get('screen') === 'kitchen'
      ? 'kitchen'
      : 'orders',
  );

  function switchScreen(next: 'orders' | 'kitchen') {
    setScreen(next);
    const url = new URL(window.location.href);

    if (next === 'kitchen') {
      url.searchParams.set('screen', 'kitchen');
    } else {
      url.searchParams.delete('screen');
    }

    window.history.replaceState({}, '', url);
  }

  if (new URLSearchParams(location.search).has("station")) return <StationBoard />;
  return (
    <>
      <nav className="app-switch">
        <a className="station-open" href="?station=A" target="_blank" rel="noopener">Stations ↗</a>
        <button
          className={screen === 'orders' ? 'active' : ''}
          onClick={() => switchScreen('orders')}
        >
          Order Creation
        </button>
        <button
          className={screen === 'kitchen' ? 'active' : ''}
          onClick={() => switchScreen('kitchen')}
        >
          Kitchen Display
        </button>
      </nav>

      {screen === 'orders' ? <OrderCreation /> : <KitchenDisplay />}
    </>
  );
}
