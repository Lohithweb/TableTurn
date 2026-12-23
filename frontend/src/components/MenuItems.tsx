import { useEffect, useMemo, useState } from 'react';
import type { Brand, Dish } from '../types/order';
import { money } from './money';

type Props = {
  menu: Dish[];
  onAdd: (dishId: string) => void;
  loading: boolean;
  disabled: boolean;
  error?: string;
};

export default function MenuItems({
  menu,
  onAdd,
  loading,
  disabled,
  error,
}: Props) {
  const [brand, setBrand] = useState<'All brands' | Brand>('All brands');
  const [search, setSearch] = useState('');

  const brands = useMemo(() => {
    const unique = Array.from(new Set(menu.map((d) => d.brand))).sort();
    return ['All brands', ...unique];
  }, [menu]);

  useEffect(() => {
    if (brand !== 'All brands' && !brands.includes(brand)) {
      setBrand('All brands');
    }
  }, [brand, brands]);

  const visible = useMemo(
    () =>
      menu.filter(
        (d) =>
          d.available &&
          (brand === 'All brands' || d.brand === brand) &&
          d.name.toLowerCase().includes(search.trim().toLowerCase())
      ),
    [menu, brand, search]
  );

  return (
    <section className="panel menu-panel" aria-labelledby="menu-title">
      <div className="panel-heading">
        <div>
          <h2 id="menu-title">Select items</h2>
          <p>Available dishes from live backend menu</p>
        </div>
        <span className="muted-count">{visible.length} items</span>
      </div>
      <label className="search-label">
        <span className="sr-only">Search menu</span>
        <input
          type="search"
          placeholder="Search dishes…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="brand-tabs" aria-label="Filter by brand">
        {brands.map((b) => (
          <button
            type="button"
            key={b}
            aria-pressed={brand === b}
            className={brand === b ? 'active' : ''}
            onClick={() => setBrand(b)}
          >
            {b}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="empty">Loading menu for selected kitchen…</p>
      ) : error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : visible.length === 0 ? (
        <p className="empty">No available dishes found for this kitchen.</p>
      ) : (
        <div className="menu-list">
          {visible.map((dish) => (
            <article key={dish.id} className="dish-row">
              <div className="dish-info">
                <span className="brand-name">{dish.brand}</span>
                <h3>{dish.name}</h3>
              </div>
              <span className="dish-price">{money(dish.pricePaise)}</span>
              <button
                type="button"
                className="add-button"
                aria-label={'Add ' + dish.name}
                disabled={disabled}
                onClick={() => onAdd(dish.id)}
              >
                + Add
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
