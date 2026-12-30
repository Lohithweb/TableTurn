import { createElement, useEffect, useState, useRef } from "react";
import {
  ORDER_SOURCES,
  type OrderSource,
  type Dish,
  type KitchenId,
  type OrderReceipt,
} from "../types/order";
import { orderService } from "../services/api";
import { KITCHENS } from "../kitchens";
import { icons } from "../components/icons";

function I({ n, s = 18 }: { n: string; s?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={s}
      height={s}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {icons[n].map(([tag, attrs]) => createElement(tag, attrs))}
    </svg>
  );
}
const brands = ["All dishes", "Bowlful", "WrapStreet", "Desi Dabba"];
const brandIcons = ["layout-grid", "soup", "sandwich", "cooking-pot"];
const featured = [31, 5, 21, 8, 30, 6, 9, 11, 24, 10, 18, 3].map(
  (i) => "menu-" + i,
);
const rank = (d: Dish) =>
  featured.includes(d.id) ? featured.indexOf(d.id) : 99;
const money = (n: number) => "₹" + (n / 100).toLocaleString("en-IN");
const samplePhotos: Record<string, number> = {
  "dish-001": 31,
  "dish-002": 9,
  "dish-003": 7,
  "dish-004": 5,
  "dish-005": 36,
  "dish-006": 34,
  "dish-007": 21,
  "dish-008": 4,
  "dish-009": 24,
};
const photo = (d: Dish) =>
  "/food/" +
  (samplePhotos[d.id] ? "menu-" + samplePhotos[d.id] : d.id) +
  ".webp";
const prep = (d: Dish) =>
  !d.prepTime
    ? "Time pending"
    : d.prepTime.replace(/^0:/, "").replace(/\s*m.*$/i, "") + " min";
const sourceName = (s: OrderSource) =>
  ORDER_SOURCES.find((o) => o.value === s)?.label;
const locationName = (k: KitchenId) => KITCHENS.find((o) => o.id === k)?.label;
function Badge({ d }: { d: Dish }) {
  return <span className={"badge b" + brands.indexOf(d.brand)}>{d.brand}</span>;
}

export default function OrderCreation() {
  const [k, setK] = useState<KitchenId>(new URLSearchParams(location.search).get("kitchen")==="WHITEFIELD"?"WHITEFIELD":"HSR"),
    [source, setSource] = useState<OrderSource>("COUNTER");
  const [menu, setMenu] = useState<Dish[]>([]),
    [cart, setCart] = useState<Record<string, number>>({});
  const [apps, setApps] = useState(false),
    [q, search] = useState(""),
    [brand, filter] = useState(0);
  const [fav, star] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.ttFav || "[]");
    } catch {
      return [];
    }
  });
  const [liked, onlyLiked] = useState(false),
    [live, onlyLive] = useState(false),
    [drawer, open] = useState(false);
  const [focus, detail] = useState<Dish>(),
    [receipt, save] = useState<OrderReceipt>();
  const [loading, load] = useState(true),
    [busy, submit] = useState(false),
    [error, fail] = useState(""),
    [retry, reload] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const searchBar = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !modal.current?.open &&
        !drawer &&
        e.target !== searchBar.current
      ) {
        e.preventDefault();
        searchBar.current?.focus();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [drawer]);
  useEffect(() => {
    let active = true;
    load(true);
    setMenu([]);
    fail("");
    orderService
      .getMenu(k)
      .then((r) => {
        if (active) setMenu(r);
      })
      .catch((e) => {
        if (active) fail(e.message);
      })
      .finally(() => {
        if (active) load(false);
      });
    return () => {
      active = false;
    };
  }, [k, retry]);
  useEffect(() => {
    if (focus || receipt) modal.current?.showModal();
    else modal.current?.close();
  }, [focus, receipt]);
  function close() {
    detail(undefined);
    save(undefined);
  }
  function toggle(d: Dish) {
    const a = fav.includes(d.id)
      ? fav.filter((x) => x !== d.id)
      : [...fav, d.id];
    star(a);
    try {
      localStorage.ttFav = JSON.stringify(a);
    } catch {}
  }
  const price = (d: Dish) => (apps ? d.appPricePaise : d.pricePaise);
  const ok = (d: Dish) => d.available && price(d) != null;
  const selected = menu.filter((d) => cart[d.id]);
  const total = selected.reduce((v, d) => v + cart[d.id] * (price(d) ?? 0), 0);
  const count = selected.reduce((v, d) => v + cart[d.id], 0);
  const shown = menu
    .filter(
      (d) =>
        (!brand || brands[brand] === d.brand) &&
        (!liked || fav.includes(d.id)) &&
        (!live || ok(d)) &&
        [d.name, d.brand, ...d.bases]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(ok(b)) - Number(ok(a)) ||
        rank(a) - rank(b) ||
        a.name.localeCompare(b.name),
    );
  function change(d: Dish, n: number) {
    if (!busy && ok(d))
      setCart((c) => ({
        ...c,
        [d.id]: Math.max(0, Math.min(99, (c[d.id] || 0) + n)),
      }));
  }
  function controls(d: Dish) {
    if (!ok(d))
      return <small>{!d.available ? "Sold out here" : "Price pending"}</small>;
    return cart[d.id] ? (
      <div className="qty">
        <button
          disabled={busy}
          aria-label={"Remove one " + d.name}
          onClick={() => change(d, -1)}
        >
          <I n="minus" s={15} />
        </button>
        {cart[d.id]}
        <button
          aria-label={"Add one " + d.name}
          disabled={busy || cart[d.id] >= 99}
          onClick={() => change(d, 1)}
        >
          <I n="plus" s={15} />
        </button>
      </div>
    ) : (
      <button
        className="add"
        disabled={busy}
        aria-label={"Add " + d.name}
        onClick={() => change(d, 1)}
      >
        <I n="plus" s={16} />
        Add
      </button>
    );
  }
  async function send() {
    if (busy || !count) return;
    submit(true);
    fail("");
    try {
      const result = await orderService.createOrder({
        source,
        kitchenId: k,
        priceChannel: apps ? "APPS" : "OWN_SITE",
        items: selected.map((d) => ({ dishId: d.id, quantity: cart[d.id] })),
      });
      setCart({});
      open(false);
      detail(undefined);
      save(result);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      submit(false);
    }
  }
  return (
    <>
      <header>
        <nav>
          <strong>
            <i>
              <I n="soup" s={27} />
            </i>
            TableTurn
          </strong>
          <span className="qa">
            {menu.length === 9 ? "QA · Sample menu" : "QA workspace"}
          </span>
          <label className="loc">
            <I n="map-pin" />
            <select
              aria-label="Kitchen"
              disabled={busy}
              value={k}
              onChange={(e) => {
                if (
                  !count ||
                  confirm("Clear this order and switch kitchens?")
                ) {
                  setCart({});
                  setK(e.target.value as KitchenId);
                }
              }}
            >
              {KITCHENS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
            <I n="chevron-down" s={15} />
          </label>
          <div className="switch">
            {["Sample", "Apps"].map((x, i) => (
              <button
                key={x}
                disabled={
                  busy ||
                  (i === 1 && !menu.some((d) => d.appPricePaise != null))
                }
                title={
                  i === 1 && !menu.some((d) => d.appPricePaise != null)
                    ? "This sample database has no app prices"
                    : x
                }
                aria-pressed={apps === !!i}
                onClick={() => {
                  if (i && selected.some((d) => d.appPricePaise == null))
                    return alert("Remove dishes missing app prices first.");
                  setApps(!!i);
                }}
              >
                {x}
              </button>
            ))}
          </div>
        </nav>
      </header>
      <main>
        <section>
          <div className="intro">
            <h1>
              Kitchen <em>menu</em>
              <img src="/chilli.webp" alt="" />
            </h1>
            <label className="search">
              <I n="search" s={20} />
              <input
                ref={searchBar}
                type="search"
                placeholder="Search dishes or bases"
                aria-label="Search dishes or bases"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <kbd>/</kbd>
            </label>
          </div>
          <div className="tabs">
            {brands.map((b, i) => (
              <button
                key={b}
                className={"b" + i}
                aria-pressed={brand === i}
                onClick={() => filter(i)}
              >
                <I n={brandIcons[i]} />
                {b}
              </button>
            ))}
            <button
              className="heart"
              title="Favourites"
              aria-label="Favourites"
              aria-pressed={liked}
              onClick={() => onlyLiked(!liked)}
            >
              <I n="heart" />
              <span>Favourites</span>
            </button>
          </div>
          <div className="meta">
            <b>
              {shown.length} {shown.length === 1 ? "dish" : "dishes"}
            </b>{" "}
            <span>·</span> {apps ? "App" : "Sample"} prices
            <label>
              <input
                type="checkbox"
                checked={live}
                onChange={() => onlyLive(!live)}
              />
              Available only
            </label>
          </div>
          {loading ? (
            <p>Loading kitchen menu…</p>
          ) : !menu.length ? (
            <p>
              {error} <button onClick={() => reload(retry + 1)}>Retry</button>
            </p>
          ) : !shown.length ? (
            <p>
              No dishes match.{" "}
              <button
                onClick={() => {
                  filter(0);
                  search("");
                  onlyLiked(false);
                  onlyLive(false);
                }}
              >
                Reset filters
              </button>
            </p>
          ) : null}
          <div className="grid">
            {shown.map((d) => (
              <article key={d.id} className={ok(d) ? "" : "off"}>
                <button
                  className="photo"
                  aria-label={"Details for " + d.name}
                  onClick={() => detail(d)}
                >
                  <img src={photo(d)} alt="" loading="lazy" />
                </button>
                <button
                  className="like"
                  aria-label={"Favourite " + d.name}
                  aria-pressed={fav.includes(d.id)}
                  onClick={() => toggle(d)}
                >
                  <I n="heart" s={17} />
                </button>
                <div className="info">
                  <div className="row">
                    <Badge d={d} />
                    <small>
                      <I n="clock" s={13} />
                      {prep(d)}
                    </small>
                  </div>
                  <button className="name" onClick={() => detail(d)}>
                    {d.name}
                  </button>
                  <div className="row">
                    <b>{price(d) != null ? money(price(d)!) : "—"}</b>
                    {controls(d)}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <p className="note">Illustrative photos · Test orders only</p>
        </section>
        <button className="dock" onClick={() => open(true)}>
          <I n="shopping-bag" />
          View order ({count})<b>{money(total)}</b>
        </button>
        {drawer && (
          <button
            aria-label="Close order"
            className="veil"
            onClick={() => open(false)}
          />
        )}
        <aside className={drawer ? "open" : ""}>
          <div className="top">
            <h2>
              Order <em>ticket</em>
            </h2>
            <span>{count}</span>
            {count > 0 && (
              <button
                disabled={busy}
                onClick={() => {
                  setCart({});
                  fail("");
                }}
              >
                Clear
              </button>
            )}
            <button
              className="hide"
              aria-label="Hide order"
              onClick={() => open(false)}
            >
              <I n="x" />
            </button>
          </div>
          <h4>Order source</h4>
          <div className="sources">
            {ORDER_SOURCES.map((o, i) => (
              <button
                key={o.value}
                disabled={busy}
                aria-pressed={source === o.value}
                onClick={() => setSource(o.value)}
              >
                <I n={["store", "chef-hat", "qr-code", "monitor"][i]} />
                {o.label}
              </button>
            ))}
          </div>
          <div className="lines">
            {!count ? (
              <div className="empty">
                <i>
                  <I n="shopping-bag" s={36} />
                </i>
                <b>No dishes yet</b>
                <small>Choose a dish from the menu.</small>
              </div>
            ) : (
              selected.map((d) => (
                <div className="line" key={d.id}>
                  <img src={photo(d)} alt="" />
                  <div>
                    <b>{d.name}</b>
                    <div className="row">
                      {controls(d)}
                      <b>{money(price(d)! * cart[d.id])}</b>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="bill">
            <div className="row">
              Estimated total<b>{money(total)}</b>
            </div>
            {error && menu.length > 0 && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={!count || busy}
              onClick={send}
            >
              {busy ? "Saving…" : "Create order"}
              <I n="arrow-right" />
            </button>
            <small>Final total confirmed on submission.</small>
          </div>
        </aside>
      </main>
      <dialog ref={modal} onCancel={close}>
        <button className="close" onClick={close} aria-label="Close">
          <I n="x" />
        </button>
        {focus && (
          <>
            <img className="cover" src={photo(focus)} alt="" />
            <section>
              <Badge d={focus} />
              <h2>{focus.name}</h2>
              <p>
                {prep(focus)} · {locationName(k)}
              </p>
              <div className="row">
                <b>
                  {price(focus) != null
                    ? money(price(focus)!)
                    : "Price pending"}
                </b>
                {controls(focus)}
              </div>
              {focus.bases.map((base) => (
                <div key={base}>
                  <h4>Base preparation</h4>
                  <b>{base}</b>
                  {menu
                    .filter((d) => d.id !== focus.id && d.bases.includes(base))
                    .map((d) => (
                      <button
                        className="related"
                        key={d.id}
                        onClick={() => detail(d)}
                      >
                        <img src={photo(d)} alt="" />
                        {d.name}
                        <I n="arrow-right" />
                      </button>
                    ))}
                </div>
              ))}
            </section>
          </>
        )}
        {receipt && (
          <section className="receipt">
            <I n="check" s={34} />
            <h2>Order saved</h2>
            <p>
              {sourceName(receipt.source)} · {locationName(receipt.kitchenId)} ·{" "}
              {receipt.priceChannel === "APPS" ? "Apps" : "Sample"}
            </p>
            <small>
              {receipt.status} · {receipt.orderId}
            </small>
            {receipt.items.map((i) => (
              <div key={i.dishId} className="row">
                {i.quantity} × {i.name}
                <b>{money(i.lineTotalPaise)}</b>
              </div>
            ))}
            <div className="row">
              Server total<b>{money(receipt.totalPaise)}</b>
            </div>
            <button className="primary" onClick={close}>
              New order
            </button>
          </section>
        )}
      </dialog>
    </>
  );
}
