// Explicit local QA run only. Creates four or five orders in the local test database.
const assert = require("node:assert/strict");
const root = "http://127.0.0.1:" + (process.env.PORT || 3003);
async function api(route, method = "GET", body, expected = 200) {
  const res = await fetch(root + route, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  assert.equal(res.status, expected, route + " " + JSON.stringify(data));
  return data;
}
async function main() {
  assert.equal((await api("/health")).status, "ok");
  const menu = await api("/api/kitchens/HSR/dishes");
  const whitefield = await api("/api/kitchens/WHITEFIELD/dishes");
  const full = menu.some((d) => d.id === "menu-31");
  const [first, second, blocked] = full
    ? ["menu-31", "menu-9", "menu-25"]
    : ["dish-001", "dish-002", "dish-006"];
  const items = [
    { dishId: first, quantity: 2 },
    { dishId: second, quantity: 1 },
  ];
  const input = { source: "COUNTER", kitchenId: "HSR", items };
  const price = (id, field = "pricePaise") =>
    menu.find((d) => d.id === id)[field];
  const expected = 2 * price(first) + price(second);
  assert.equal(menu.length, full ? 40 : 9);
  assert.equal(whitefield.length, menu.length);
  assert.equal(menu.find((d) => d.id === blocked).available, false);
  assert.equal(whitefield.find((d) => d.id === blocked).available, !full);
  if (full) {
    assert.equal(menu.filter((d) => d.available).length, 25);
    assert.equal(menu.filter((d) => d.appPricePaise === null).length, 5);
    assert.equal(new Set(menu.flatMap((d) => d.bases)).size, 24);
    const apps = await api(
      "/api/orders",
      "POST",
      { ...input, priceChannel: "APPS", totalPaise: 1 },
      201,
    );
    assert.equal(
      apps.totalPaise,
      2 * price(first, "appPricePaise") + price(second, "appPricePaise"),
    );
    assert.equal(apps.priceChannel, "APPS");
    assert.deepEqual(await api("/api/orders/" + apps.orderId), apps);
    console.log("PASS apps", apps.totalPaise);
  } else assert.equal(expected, 62000);
  const pending = menu.find((d) => d.available && d.appPricePaise === null);
  const missing = await api(
    "/api/orders",
    "POST",
    {
      ...input,
      priceChannel: "APPS",
      items: [{ dishId: pending.id, quantity: 1 }],
    },
    409,
  );
  assert.equal(missing.code, "PRICE_MISSING");
  await api("/api/orders", "POST", { ...input, priceChannel: "UNKNOWN" }, 400);
  let id;
  for (const source of ["COUNTER", "CAPTAIN", "TABLE_QR", "ORDER_DESK"]) {
    const payload =
      source === "COUNTER"
        ? input
        : {
            ...input,
            source,
            totalPaise: 1,
            items: items.map((i) => ({
              ...i,
              pricePaise: 1,
              unitPricePaise: 1,
              price: 1,
              lineTotalPaise: 1,
            })),
          };
    const r = await api("/api/orders", "POST", payload, 201);
    assert.equal(r.totalPaise, expected);
    assert.equal(r.status, "CREATED");
    assert.equal(r.source, source);
    assert.equal(r.kitchenId, "HSR");
    assert.deepEqual(
      r.items.map((x) => x.lineTotalPaise),
      [2 * price(first), price(second)],
    );
    id = r.orderId;
    assert.deepEqual(await api("/api/orders/" + id), r);
    console.log("PASS", source, id, r.totalPaise, "paise, persisted");
  }
  const path = "/api/orders/" + id;
  const error = await api(
    path + "/status",
    "PATCH",
    { status: "DELIVERED" },
    409,
  );
  assert.equal(error.code, "ILLEGAL_STATUS_CHANGE");
  assert.equal((await api(path)).status, "CREATED");
  assert.equal(
    (await api(path + "/status", "PATCH", { status: "CANCELLED" })).status,
    "CANCELLED",
  );
  await api(path + "/status", "PATCH", { status: "CREATED" }, 409);
  assert.equal((await api(path)).status, "CANCELLED");
  for (const [patch, code] of [
    [{ items: [] }, 400],
    [{ source: "DINING" }, 400],
    [{ items: [items[0], items[0]] }, 400],
    [{ items: [{ dishId: first, quantity: 0 }] }, 400],
    [{ items: [items[0], { dishId: blocked, quantity: 1 }] }, 409],
  ]) {
    await api("/api/orders", "POST", { ...input, ...patch }, code);
  }
  console.log(
    "PASS invalid transitions, persisted state, kitchen availability and input checks",
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
