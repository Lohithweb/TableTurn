// Comprehensive integration tests for Week 2 Task 3:
// Database schema, seed data, constraints, transactions, and HTTP APIs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { DatabaseClient } = require("../dist/db");
const { createApp } = require("../dist/app");

async function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

async function req(baseUrl, method, urlPath, body) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

async function run() {
  let passed = 0;
  function ok(label) {
    passed += 1;
    console.log(`PASS [${passed}] ${label}`);
  }

  // 1. Migrations + idempotent seeding on a fresh temp SQLite database file
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tableturn-test-"));
  const dbPath = path.join(tempDir, "tableturn.sqlite");
  const schemaPath = path.resolve(__dirname, "../../database/schema.sql");
  const seedPath = path.resolve(__dirname, "../../database/seed.sql");

  let db = await DatabaseClient.create({
    dbPath,
    schemaPath,
    seedPath,
    seedOnInit: true,
  });
  ok("Database migration (schema.sql) and initial seed (seed.sql) succeeded");

  // Re-open and re-seed to confirm idempotency and disk persistence
  db.close();
  db = await DatabaseClient.create({
    dbPath,
    schemaPath,
    seedPath,
    seedOnInit: true,
  });

  const expectedCounts = {
    companies: 1,
    outlets: 2,
    kitchens: 2,
    staff_users: 3,
    brands: 3,
    menu_dishes: 9,
    shared_base_preparations: 5,
    dish_base_preparations: 14,
    kitchen_dish_availability: 18,
    orders: 2,
    order_items: 4,
  };
  for (const [table, expected] of Object.entries(expectedCounts)) {
    const row = db.get(`SELECT COUNT(*) AS cnt FROM ${table}`);
    assert.equal(Number(row.cnt), expected, `Row count mismatch on ${table}`);
  }
  ok("All 11 tables populated with idempotent seed data");

  // 2. Database-level relationship & constraint checks
  assert.throws(() => {
    db.run(
      `INSERT INTO orders (id, company_id, kitchen_id, order_source, order_status, order_total)
       VALUES ('bad-src', 'comp-tableturn', 'HSR', 'SWIGGY', 'CREATED', 0)`
    );
  });
  ok("DB rejects unapproved order_source via CHECK constraint");

  assert.throws(() => {
    db.run(
      `INSERT INTO orders (id, company_id, kitchen_id, order_source, order_status, order_total)
       VALUES ('bad-comp', 'other-company', 'HSR', 'COUNTER', 'CREATED', 0)`
    );
  });
  ok("DB rejects cross-company (kitchen_id, company_id) via composite FK");

  assert.throws(() => {
    db.run(
      `INSERT INTO order_items (id, order_id, dish_id, quantity, unit_price, item_subtotal)
       VALUES ('bad-dish', 'ord-sample-001', 'dish-does-not-exist', 1, 100, 100)`
    );
  });
  ok("DB rejects invalid dish_id via FK constraint");

  assert.throws(() => {
    db.run(
      `INSERT INTO order_items (id, order_id, dish_id, quantity, unit_price, item_subtotal)
       VALUES ('bad-sub', 'ord-sample-001', 'dish-003', 2, 21000, 100)`
    );
  });
  ok("DB rejects mismatched item_subtotal != quantity * unit_price");

  // Check reusable shared base preparation links
  const makhaniDishes = db.all(
    `SELECT dish_id FROM dish_base_preparations WHERE base_preparation_id = 'base-makhani-gravy' ORDER BY dish_id`
  );
  assert.deepEqual(
    makhaniDishes.map((r) => r.dish_id),
    ["dish-001", "dish-002"]
  );
  ok("Shared base preparation reused across multiple dishes");

  // 3. Start Express server against test DB
  const app = createApp(db);
  const { server, baseUrl } = await startServer(app);

  try {
    // Health & metadata endpoints
    const health = await req(baseUrl, "GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.status, "success");
    ok("GET /health returns 200 success");

    const sourcesRes = await req(baseUrl, "GET", "/api/order-sources");
    assert.equal(sourcesRes.status, 200);
    assert.deepEqual(sourcesRes.json.orderSources, [
      "COUNTER",
      "CAPTAIN",
      "TABLE_QR",
      "ORDER_DESK",
    ]);
    ok("GET /api/order-sources returns the 4 approved order sources");

    const kitchensRes = await req(baseUrl, "GET", "/api/kitchens");
    assert.equal(kitchensRes.status, 200);
    assert.equal(kitchensRes.json.kitchens.length, 2);
    ok("GET /api/kitchens returns active kitchens");

    // Kitchen-wise dish availability
    const hsrMenu = await req(baseUrl, "GET", "/api/kitchens/HSR/dishes");
    assert.equal(hsrMenu.status, 200);
    assert.ok(hsrMenu.json.dishes.length >= 2);
    assert.equal(
      hsrMenu.json.dishes.some((d) => d.id === "dish-006"),
      false,
      "dish-006 must NOT appear as available in HSR"
    );
    assert.equal(
      hsrMenu.json.dishes.some((d) => d.id === "dish-003"),
      true,
      "dish-003 MUST appear as available in HSR"
    );
    ok("GET /api/kitchens/HSR/dishes excludes unavailable dish-006 and includes dish-003");

    const wfMenu = await req(baseUrl, "GET", "/api/kitchens/WHITEFIELD/dishes");
    assert.equal(wfMenu.status, 200);
    assert.equal(
      wfMenu.json.dishes.some((d) => d.id === "dish-006"),
      true,
      "dish-006 MUST appear as available in WHITEFIELD"
    );
    assert.equal(
      wfMenu.json.dishes.some((d) => d.id === "dish-003"),
      false,
      "dish-003 must NOT appear as available in WHITEFIELD"
    );
    ok("GET /api/kitchens/WHITEFIELD/dishes excludes unavailable dish-003 and includes dish-006");

    // Dish detail & server price endpoint
    const dishRes = await req(baseUrl, "GET", "/api/dishes/dish-001");
    assert.equal(dishRes.status, 200);
    assert.equal(dishRes.json.pricePaise, 22000);
    assert.equal(dishRes.json.brandId, "brand-bowlful");
    assert.equal(dishRes.json.basePreparations.length, 2);
    assert.equal(dishRes.json.kitchenAvailability.length, 2);
    ok("GET /api/dishes/dish-001 returns server price, brand, base preps, and availability");

    // Unknown kitchen / unknown dish
    assert.equal(
      (await req(baseUrl, "GET", "/api/kitchens/UNKNOWN/dishes")).status,
      404
    );
    assert.equal((await req(baseUrl, "GET", "/api/dishes/dish-999")).status, 404);
    ok("Unknown kitchen and unknown dish return 404");

    // Create order for each of the 4 approved sources + tampered client prices
    for (const source of ["COUNTER", "CAPTAIN", "TABLE_QR", "ORDER_DESK"]) {
      const created = await req(baseUrl, "POST", "/api/orders", {
        source,
        kitchenId: "HSR",
        companyId: "spoofed-company",
        orderTotal: 1,
        totalPaise: 1,
        items: [
          {
            dishId: "dish-001",
            quantity: 2,
            unitPrice: 1,
            unit_price: 1,
            pricePaise: 1,
            itemSubtotal: 2,
          },
          {
            dishId: "dish-002",
            quantity: 1,
            unitPrice: 5,
            unit_price: 5,
            pricePaise: 5,
            itemSubtotal: 5,
          },
        ],
      });
      assert.equal(created.status, 201, `Failed creating ${source} order`);
      assert.equal(created.json.source, source);
      assert.equal(created.json.companyId, "comp-tableturn");
      assert.equal(created.json.kitchenId, "HSR");
      assert.equal(created.json.totalPaise, 62000);
      assert.equal(created.json.items.length, 2);
      const item1 = created.json.items.find((i) => i.dishId === "dish-001");
      const item2 = created.json.items.find((i) => i.dishId === "dish-002");
      assert.ok(item1 && item2);
      assert.equal(item1.unitPricePaise, 22000);
      assert.equal(item1.lineTotalPaise, 44000);
      assert.equal(item2.unitPricePaise, 18000);
      assert.equal(item2.lineTotalPaise, 18000);

      // Confirm persisted order & items via GET /api/orders/:orderId
      const fetched = await req(
        baseUrl,
        "GET",
        `/api/orders/${created.json.orderId}`
      );
      assert.equal(fetched.status, 200);
      assert.equal(fetched.json.totalPaise, 62000);
      assert.equal(fetched.json.items.length, 2);
      assert.equal(fetched.json.source, source);
      ok(`POST + GET order for ${source} applies server prices (62000 paise) and ignores client tampering`);
    }

    // Adding multiple items to an existing order recalculates order total
    const baseOrder = await req(baseUrl, "POST", "/api/orders", {
      source: "COUNTER",
      kitchenId: "HSR",
      items: [{ dishId: "dish-001", quantity: 1 }],
    });
    assert.equal(baseOrder.status, 201);
    assert.equal(baseOrder.json.totalPaise, 22000);

    const added = await req(
      baseUrl,
      "POST",
      `/api/orders/${baseOrder.json.orderId}/items`,
      {
        items: [
          { dishId: "dish-004", quantity: 2, unitPrice: 1 },
          { dishId: "dish-005", quantity: 1, unitPrice: 1 },
        ],
      }
    );
    assert.equal(added.status, 200);
    // 22000 + (2 * 16000) + (1 * 15000) = 69000
    assert.equal(added.json.items.length, 3);
    assert.equal(added.json.totalPaise, 69000);
    ok("POST /api/orders/:orderId/items adds multiple items and recalculates total (69000 paise)");

    // Reject unavailable dish in HSR, allow same dish in WHITEFIELD
    const hsrUnavail = await req(baseUrl, "POST", "/api/orders", {
      source: "COUNTER",
      kitchenId: "HSR",
      items: [{ dishId: "dish-006", quantity: 1 }],
    });
    assert.equal(hsrUnavail.status, 409);
    const wfAvail = await req(baseUrl, "POST", "/api/orders", {
      source: "COUNTER",
      kitchenId: "WHITEFIELD",
      items: [{ dishId: "dish-006", quantity: 1 }],
    });
    assert.equal(wfAvail.status, 201);
    assert.equal(wfAvail.json.totalPaise, 14500);
    ok("Unavailable dish-006 rejected in HSR (409) and accepted in WHITEFIELD (201)");

    // Transaction rollback: 1 valid item + 1 unavailable item must insert NOTHING
    const beforeCount = Number(
      db.get("SELECT COUNT(*) AS cnt FROM orders").cnt
    );
    const beforeItems = Number(
      db.get("SELECT COUNT(*) AS cnt FROM order_items").cnt
    );
    const rollbackRes = await req(baseUrl, "POST", "/api/orders", {
      source: "COUNTER",
      kitchenId: "HSR",
      items: [
        { dishId: "dish-001", quantity: 1 },
        { dishId: "dish-006", quantity: 1 },
      ],
    });
    assert.equal(rollbackRes.status, 409);
    assert.equal(
      Number(db.get("SELECT COUNT(*) AS cnt FROM orders").cnt),
      beforeCount
    );
    assert.equal(
      Number(db.get("SELECT COUNT(*) AS cnt FROM order_items").cnt),
      beforeItems
    );
    ok("Transaction rolls back cleanly when any item fails validation/availability");

    // Reject bad dish ID
    assert.equal(
      (
        await req(baseUrl, "POST", "/api/orders", {
          source: "COUNTER",
          kitchenId: "HSR",
          items: [{ dishId: "dish-invalid-999", quantity: 1 }],
        })
      ).status,
      400
    );
    ok("Invalid dishId rejected with 400");

    // Reject invalid quantities
    for (const badQty of [0, -2, 1.5, 100, "2", null]) {
      const r = await req(baseUrl, "POST", "/api/orders", {
        source: "COUNTER",
        kitchenId: "HSR",
        items: [{ dishId: "dish-001", quantity: badQty }],
      });
      assert.equal(r.status, 400, `Expected 400 for quantity ${String(badQty)}`);
    }
    ok("Invalid quantities (0, -2, 1.5, 100, '2', null) rejected with 400");

    // Reject invalid source, empty items, duplicate dish
    assert.equal(
      (
        await req(baseUrl, "POST", "/api/orders", {
          source: "DINE_IN",
          kitchenId: "HSR",
          items: [{ dishId: "dish-001", quantity: 1 }],
        })
      ).status,
      400
    );
    assert.equal(
      (
        await req(baseUrl, "POST", "/api/orders", {
          source: "COUNTER",
          kitchenId: "HSR",
          items: [],
        })
      ).status,
      400
    );
    assert.equal(
      (
        await req(baseUrl, "POST", "/api/orders", {
          source: "COUNTER",
          kitchenId: "HSR",
          items: [
            { dishId: "dish-001", quantity: 1 },
            { dishId: "dish-001", quantity: 2 },
          ],
        })
      ).status,
      400
    );
    ok("Invalid order source, empty items, and duplicate dishId rejected with 400");

    // Unknown order returns 404
    assert.equal((await req(baseUrl, "GET", "/api/orders/ord-missing")).status, 404);
    ok("GET /api/orders/:orderId returns 404 for unknown order");

    console.log(`\nALL ${passed} INTEGRATION TESTS PASSED!`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error("Integration tests FAILED:", err);
  process.exitCode = 1;
});
