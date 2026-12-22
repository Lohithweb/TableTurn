import { useMemo, useState } from 'react';
import type { Brand, Dish } from '../types/order';
import { money } from './money';
const brands: ('All brands' | Brand)[] = ['All brands', 'Bowlful', 'WrapStreet', 'Desi Dabba'];
type Props = { menu: Dish[]; onAdd: (dishId: string) => void; loading: boolean; disabled: boolean };
export default function MenuItems({ menu, onAdd, loading, disabled }: Props) {
  const [brand, setBrand] = useState<'All brands' | Brand>('All brands');
  const [search, setSearch] = useState('');
  const visible = useMemo(() => menu.filter(d =>
    (brand === 'All brands' || d.brand === brand) && d.name.toLowerCase().includes(search.trim().toLowerCase())
  ), [menu, brand, search]);
  return (
    <section className="panel menu-panel" aria-labelledby="menu-title">
      <div className="panel-heading">
        <div><h2 id="menu-title">Select items</h2><p>Demo menu and prices</p></div>
        <span className="muted-count">{visible.length} items</span>
      </div>
      <label className="search-label"><span className="sr-only">Search menu</span>
        <input type="search" placeholder="Search dishes…" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <div className="brand-tabs" aria-label="Filter by brand">
        {brands.map(b => <button type="button" key={b} aria-pressed={brand === b} className={brand === b ? 'active' : ''}
          onClick={() => setBrand(b)}>{b}</button>)}
      </div>
      {loading ? <p className="empty">Loading demo menu…</p> : visible.length === 0 ?
        <p className="empty">No matching items.</p> :
        <div className="menu-list">
          {visible.map(dish => <article key={dish.id} className={'dish-row' + (dish.available ? '' : ' unavailable')}>
            <div className="dish-info"><span className="brand-name">{dish.brand}</span><h3>{dish.name}</h3>
              {!dish.available && <span className="sold-out">Unavailable (demo)</span>}</div>
            <span className="dish-price">{money(dish.pricePaise)}</span>
            <button type="button" className="add-button" aria-label={'Add ' + dish.name}
              disabled={disabled || !dish.available} onClick={() => onAdd(dish.id)}>+ Add</button>
          </article>)}
        </div>}
    </section>
  );
}
