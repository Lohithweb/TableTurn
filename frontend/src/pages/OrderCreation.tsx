import { useEffect, useState } from 'react';
import OrderSourceSelect from '../components/OrderSource';
import MenuItems from '../components/MenuItems';
import OrderSummary from '../components/OrderSummary';
import { money } from '../components/money';
import { orderService } from '../services/api';
import {
  ORDER_SOURCES,
  type Dish,
  type Kitchen,
  type KitchenId,
  type OrderItemInput,
  type OrderReceipt,
  type OrderSource,
} from '../types/order';

export default function OrderCreation() {
  const [source, setSource] = useState<OrderSource>('COUNTER');
  const [kitchens, setKitchens] = useState<Kitchen[]>([]);
  const [kitchenId, setKitchenId] = useState<KitchenId>('');
  const [kitchensLoading, setKitchensLoading] = useState(true);
  const [kitchensError, setKitchensError] = useState('');
  const [menu, setMenu] = useState<Dish[]>([]);
  const [menuError, setMenuError] = useState('');
  const [cart, setCart] = useState<OrderItemInput[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);

  useEffect(() => {
    let current = true;
    setKitchensLoading(true);
    setKitchensError('');
    orderService
      .getKitchens()
      .then((list) => {
        if (!current) return;
        setKitchens(list);
        if (list.length > 0) {
          setKitchenId(list[0].id);
        }
      })
      .catch((reason) => {
        if (current) {
          setKitchensError(
            reason instanceof Error ? reason.message : 'Could not load kitchens.'
          );
        }
      })
      .finally(() => {
        if (current) setKitchensLoading(false);
      });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (!kitchenId) {
      setMenu([]);
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    setMenu([]);
    setMenuError('');
    setError('');
    orderService
      .getMenu(kitchenId)
      .then((items) => {
        if (current) setMenu(items.filter((dish) => dish.available));
      })
      .catch((reason) => {
        if (current) {
          setMenuError(
            reason instanceof Error ? reason.message : 'Could not load menu.'
          );
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [kitchenId]);

  function changeKitchen(next: KitchenId) {
    if (busy || next === kitchenId) return;
    // Different kitchens have independent dish availability; never carry the cart over silently.
    if (
      cart.length > 0 &&
      !window.confirm(
        'Changing kitchen will clear the current selection. Continue?'
      )
    ) {
      return;
    }
    setCart([]);
    setReceipt(null);
    setKitchenId(next);
  }

  function add(dishId: string) {
    if (busy || loading || !menu.some((d) => d.id === dishId && d.available)) {
      return;
    }
    setError('');
    setCart((previous) => {
      const found = previous.find((item) => item.dishId === dishId);
      return found
        ? previous.map((item) =>
            item.dishId === dishId
              ? { ...item, quantity: Math.min(99, item.quantity + 1) }
              : item
          )
        : [...previous, { dishId, quantity: 1 }];
    });
  }

  function changeQuantity(id: string, quantity: number) {
    if (busy) return;
    setError('');
    setCart((previous) =>
      quantity <= 0
        ? previous.filter((item) => item.dishId !== id)
        : previous.map((item) =>
            item.dishId === id
              ? { ...item, quantity: Math.min(99, quantity) }
              : item
          )
    );
  }

  async function createOrder() {
    if (busy || loading || !kitchenId || !cart.length) return;
    setBusy(true);
    setError('');
    setReceipt(null);
    try {
      // Do not include client prices/totals in the order payload.
      const result = await orderService.createOrder({
        source,
        kitchenId,
        items: cart.map((item) => ({ ...item })),
      });
      setReceipt(result);
      setCart([]);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Order creation failed.'
      );
    } finally {
      setBusy(false);
    }
  }

  const selectedKitchenLabel =
    kitchens.find((k) => k.id === kitchenId)?.name ?? kitchenId;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="wordmark">
          <span className="wordmark-mark" aria-hidden="true">
            T
          </span>
          <span>TableTurn</span>
        </div>
        <span className="demo-badge">
          <span aria-hidden="true" className="demo-dot" /> Live API
        </span>
      </header>
      <main className="workspace">
        <div className="title-row">
          <div>
            <h1>Create order</h1>
            <p className="subtitle">Order entry · Backend integrated</p>
          </div>
          <label className="kitchen-select">
            <span>Kitchen</span>
            <select
              value={kitchenId}
              onChange={(event) => changeKitchen(event.target.value)}
              disabled={busy || kitchensLoading || kitchens.length === 0}
            >
              {kitchensLoading ? (
                <option value="">Loading kitchens…</option>
              ) : kitchens.length === 0 ? (
                <option value="">No kitchens available</option>
              ) : (
                kitchens.map((kitchen) => (
                  <option key={kitchen.id} value={kitchen.id}>
                    {kitchen.name}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
        {kitchensError && (
          <div className="notice" role="alert">
            <strong>Connection error.</strong> {kitchensError}
          </div>
        )}
        <div className="panel source-panel">
          <OrderSourceSelect
            value={source}
            onChange={setSource}
            disabled={busy}
          />
        </div>
        {receipt && (
          <section
            className="receipt"
            aria-live="polite"
            aria-labelledby="receipt-title"
          >
            <div>
              <h2 id="receipt-title">Order created ({receipt.status})</h2>
              <p>
                {receipt.orderId} ·{' '}
                {
                  ORDER_SOURCES.find((item) => item.value === receipt.source)
                    ?.label
                }{' '}
                · {receipt.kitchenName || selectedKitchenLabel}
              </p>
              <p className="receipt-note">
                Saved to database with server-verified pricing.
              </p>
            </div>
            <div className="receipt-amount">
              <span>Order total</span>
              <strong>{money(receipt.totalPaise)}</strong>
            </div>
            <button
              type="button"
              className="text-button"
              onClick={() => setReceipt(null)}
            >
              Dismiss
            </button>
            <details className="receipt-items">
              <summary>View order items</summary>
              {receipt.items.map((item) => (
                <p key={item.dishId}>
                  {item.name} × {item.quantity} ({money(item.unitPricePaise)}{' '}
                  each) — {money(item.lineTotalPaise)}
                </p>
              ))}
            </details>
          </section>
        )}
        <div className="content-grid">
          <MenuItems
            menu={menu}
            onAdd={add}
            loading={kitchensLoading || loading}
            disabled={busy || loading || !kitchenId}
            error={menuError}
          />
          <OrderSummary
            menu={menu}
            cart={cart}
            onQuantity={changeQuantity}
            onClear={() => {
              setCart([]);
              setError('');
            }}
            onSubmit={createOrder}
            busy={busy}
            error={error}
            disabled={loading || !kitchenId || Boolean(menuError)}
          />
        </div>
      </main>
    </div>
  );
}
