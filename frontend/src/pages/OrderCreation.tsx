import { useEffect, useState } from 'react';
import OrderSourceSelect from '../components/OrderSource';
import MenuItems from '../components/MenuItems';
import OrderSummary from '../components/OrderSummary';
import { money } from '../components/money';
import { KITCHENS } from '../mocks/menuData';
import { orderService } from '../services/api';
import { ORDER_SOURCES, type Dish, type KitchenId, type OrderItemInput, type OrderReceipt, type OrderSource } from '../types/order';

export default function OrderCreation() {
  const [source, setSource] = useState<OrderSource>('COUNTER');
  const [kitchenId, setKitchenId] = useState<KitchenId>('HSR');
  const [menu, setMenu] = useState<Dish[]>([]);
  const [cart, setCart] = useState<OrderItemInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  useEffect(() => {
    let current = true;
    setLoading(true); setMenu([]); setError('');
    orderService.getMenu(kitchenId).then(items => { if (current) setMenu(items); })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Could not load menu.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [kitchenId]);

  function changeKitchen(next: KitchenId) {
    if (busy || next === kitchenId) return;
    // A different kitchen requires fresh availability checks. Never carry the cart over silently.
    if (cart.length > 0 && !window.confirm('Changing kitchen will clear the current selection. Continue?')) return;
    setCart([]); setReceipt(null); setKitchenId(next);
  }
  function add(dishId: string) {
    if (busy || loading || !menu.some(d => d.id === dishId && d.available)) return;
    setError('');
    setCart(previous => {
      const found = previous.find(item => item.dishId === dishId);
      return found ? previous.map(item => item.dishId === dishId ? { ...item, quantity: Math.min(99, item.quantity + 1) } : item)
        : [...previous, { dishId, quantity: 1 }];
    });
  }
  function changeQuantity(id: string, quantity: number) {
    if (busy) return;
    setError('');
    setCart(previous => quantity <= 0 ? previous.filter(item => item.dishId !== id)
      : previous.map(item => item.dishId === id ? { ...item, quantity: Math.min(99, quantity) } : item));
  }
  async function createOrder() {
    if (busy || loading || !cart.length) return;
    setBusy(true); setError(''); setReceipt(null);
    try {
      // Do not include client prices/totals in the order payload.
      const result = await orderService.createOrder({ source, kitchenId, items: cart.map(item => ({ ...item })) });
      setReceipt(result); setCart([]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order creation failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="wordmark"><span className="wordmark-mark" aria-hidden="true">T</span><span>TableTurn</span></div>
        <span className="demo-badge"><span aria-hidden="true" className="demo-dot" /> Mock mode</span>
      </header>
      <main className="workspace">
        <div className="title-row">
          <div><h1>Create order</h1><p className="subtitle">Order entry · Frontend preview</p></div>
          <label className="kitchen-select"><span>Demo kitchen</span><select value={kitchenId}
            onChange={event => changeKitchen(event.target.value as KitchenId)} disabled={busy}>
            {KITCHENS.map(kitchen => <option key={kitchen.id} value={kitchen.id}>{kitchen.label}</option>)}
          </select></label>
        </div>
        <div className="notice" role="status"><strong>Preview mode.</strong> Sample menu and prices only. No live API or database is connected; no customer orders are stored.</div>
        <div className="panel source-panel"><OrderSourceSelect value={source} onChange={setSource} disabled={busy} /></div>
        {receipt && <section className="receipt" aria-live="polite" aria-labelledby="receipt-title">
          <div><h2 id="receipt-title">Demo order created</h2>
            <p>{receipt.orderId} · {ORDER_SOURCES.find(item => item.value === receipt.source)?.label} · {KITCHENS.find(item => item.id === receipt.kitchenId)?.label}</p>
            <p className="receipt-note">Simulated response only; not saved to a database.</p>
          </div>
          <div className="receipt-amount"><span>Mock response total</span><strong>{money(receipt.totalPaise)}</strong></div>
          <button type="button" className="text-button" onClick={() => setReceipt(null)}>Dismiss</button>
          <details className="receipt-items">
            <summary>View demo order items</summary>
            {receipt.items.map(item => <p key={item.dishId}>{item.name} × {item.quantity} — {money(item.lineTotalPaise)}</p>)}
          </details>
        </section>}
        <div className="content-grid">
          <MenuItems menu={menu} onAdd={add} loading={loading} disabled={busy || loading} />
          <OrderSummary menu={menu} cart={cart} onQuantity={changeQuantity} onClear={() => { setCart([]); setError(''); }}
            onSubmit={createOrder} busy={busy} error={error} disabled={loading} />
        </div>
      </main>
    </div>
  );
}
