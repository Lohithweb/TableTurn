import type { Dish, OrderItemInput } from '../types/order';
import { money } from './money';

type Props = {
  menu: Dish[];
  cart: OrderItemInput[];
  onQuantity: (id: string, quantity: number) => void;
  onClear: () => void;
  onSubmit: () => void;
  busy: boolean;
  error: string;
  disabled: boolean;
};

export default function OrderSummary({
  menu,
  cart,
  onQuantity,
  onClear,
  onSubmit,
  busy,
  error,
  disabled,
}: Props) {
  const lines = cart.flatMap((line) => {
    const dish = menu.find((item) => item.id === line.dishId);
    return dish ? [{ ...line, dish }] : [];
  });
  const total = lines.reduce(
    (sum, line) => sum + line.quantity * line.dish.pricePaise,
    0
  );
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <section className="panel summary-panel" aria-labelledby="summary-title">
      <div className="panel-heading">
        <div>
          <h2 id="summary-title">Order summary</h2>
          <p>
            {count} selected {count === 1 ? 'item' : 'items'}
          </p>
        </div>
        <button
          type="button"
          className="text-button"
          disabled={busy || count === 0}
          onClick={onClear}
        >
          Clear
        </button>
      </div>
      {lines.length === 0 ? (
        <div className="empty cart-empty">
          <strong>No items selected</strong>
          <span>Add dishes from the menu.</span>
        </div>
      ) : (
        <div className="cart-list">
          {lines.map((line) => (
            <div className="cart-line" key={line.dishId}>
              <div className="cart-line-main">
                <h3>{line.dish.name}</h3>
                <span className="hint">
                  {money(line.dish.pricePaise)} each
                </span>
              </div>
              <div className="cart-line-controls">
                <div className="quantity">
                  <button
                    type="button"
                    aria-label={'Decrease ' + line.dish.name}
                    disabled={busy}
                    onClick={() => onQuantity(line.dishId, line.quantity - 1)}
                  >
                    −
                  </button>
                  <span aria-label="Quantity">{line.quantity}</span>
                  <button
                    type="button"
                    aria-label={'Increase ' + line.dish.name}
                    disabled={busy || line.quantity >= 99}
                    onClick={() => onQuantity(line.dishId, line.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <strong>{money(line.quantity * line.dish.pricePaise)}</strong>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="total-row">
        <span>Estimated total</span>
        <strong>{money(total)}</strong>
      </div>
      <p className="hint">
        Final prices, subtotals and order total are calculated by the backend
        server on submit.
      </p>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="primary-button"
        disabled={disabled || busy || count === 0}
        onClick={onSubmit}
      >
        {busy ? 'Creating order…' : 'Create order'}
      </button>
    </section>
  );
}
