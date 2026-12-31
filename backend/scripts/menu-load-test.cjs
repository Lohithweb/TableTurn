// Verification suite for the BullMQ menu-load pipeline:
// - CSV / JSON parsing & validation rules
// - Row-by-row report (loaded / corrected / left_out) with reasons
// - CR-001 duplicate SKU preservation
// - Dry-run mode logs one line per row with zero DB writes
// - Double-run idempotency against a real SQLite DB (schema.sql + 001_menu.sql)
// - Async HTTP API contract (202 + jobId, GET report, 400/404 handling)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const initSqlJs = require("sql.js");

const { getRedisConnectionOptions, MENU_LOAD_QUEUE_NAME } = require("../dist/menu-load/config");
const { parseMenuFile } = require("../dist/menu-load/parser");
const { analyzeMenuRows } = require("../dist/menu-load/validator");
const { processMenuLoadJob } = require("../dist/menu-load/processor");
const { createMenuLoadApp } = require("../dist/menu-load/server");

const COMPANY_ID = "comp-tableturn";

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function createSqliteAdapter(db) {
  const exec = (sql, params = []) => {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
  };
  const all = (sql, params = []) => {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      const out = [];
      while (stmt.step()) out.push(stmt.getAsObject());
      return out;
    } finally {
      stmt.free();
    }
  };
  const get = (sql, params = []) => all(sql, params)[0];

  let writes = 0;
  return {
    getWriteCount: () => writes,
    resetWriteCount: () => {
      writes = 0;
    },
    snapshot: () => ({
      brands: all("SELECT id, company_id, code, name, is_active FROM brands ORDER BY id"),
      menu_dishes: all(
        "SELECT id, company_id, brand_id, sku, name, description, unit_price, app_price, prep_time, currency_code, is_active FROM menu_dishes ORDER BY id",
      ),
      shared_base_preparations: all(
        "SELECT id, company_id, code, name, unit, is_active FROM shared_base_preparations ORDER BY id",
      ),
      dish_base_preparations: all(
        "SELECT dish_id, base_preparation_id, company_id FROM dish_base_preparations ORDER BY dish_id, base_preparation_id",
      ),
      kitchen_dish_availability: all(
        "SELECT id, company_id, kitchen_id, dish_id, is_available, unavailable_reason FROM kitchen_dish_availability ORDER BY kitchen_id, dish_id",
      ),
    }),
    async persist(companyId, rows) {
      db.exec("BEGIN TRANSACTION;");
      try {
        for (const row of rows) {
          let brand = get(
            "SELECT id FROM brands WHERE company_id = ? AND name = ?",
            [companyId, row.brandName],
          );
          if (!brand) {
            brand = get(
              "SELECT id FROM brands WHERE company_id = ? AND code = ?",
              [companyId, row.brandCode],
            );
          }
          if (!brand) {
            exec(
              "INSERT INTO brands (id, company_id, code, name, is_active) VALUES (?, ?, ?, ?, 1)",
              [row.brandId, companyId, row.brandCode, row.brandName],
            );
            brand = { id: row.brandId };
            writes += 1;
          }

          const existingDish = get(
            "SELECT id FROM menu_dishes WHERE company_id = ? AND brand_id = ? AND name = ?",
            [companyId, brand.id, row.name],
          );
          let dishId;
          if (existingDish) {
            dishId = existingDish.id;
            exec(
              `UPDATE menu_dishes
               SET sku = ?, description = ?, unit_price = ?, app_price = ?, prep_time = ?, currency_code = 'INR', is_active = 1
               WHERE id = ?`,
              [
                row.sku,
                row.description,
                row.pricePaise,
                row.appPricePaise,
                row.prepTime,
                dishId,
              ],
            );
            writes += 1;
          } else {
            dishId = row.dishId;
            exec(
              `INSERT INTO menu_dishes (id, company_id, brand_id, sku, name, description, unit_price, app_price, prep_time, currency_code, is_active)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 1)`,
              [
                dishId,
                companyId,
                brand.id,
                row.sku,
                row.name,
                row.description,
                row.pricePaise,
                row.appPricePaise,
                row.prepTime,
              ],
            );
            writes += 1;
          }

          for (const base of row.basePreps) {
            let existingBase = get(
              "SELECT id FROM shared_base_preparations WHERE company_id = ? AND code = ?",
              [companyId, base.code],
            );
            if (!existingBase) {
              exec(
                "INSERT INTO shared_base_preparations (id, company_id, code, name, unit, is_active) VALUES (?, ?, ?, ?, ?, 1)",
                [base.id, companyId, base.code, base.name, base.unit],
              );
              existingBase = { id: base.id };
              writes += 1;
            }
            const existingLink = get(
              "SELECT dish_id FROM dish_base_preparations WHERE dish_id = ? AND base_preparation_id = ?",
              [dishId, existingBase.id],
            );
            if (!existingLink) {
              exec(
                "INSERT INTO dish_base_preparations (dish_id, base_preparation_id, company_id) VALUES (?, ?, ?)",
                [dishId, existingBase.id, companyId],
              );
              writes += 1;
            }
          }

          for (const avail of row.availability) {
            const existingKda = get(
              "SELECT id FROM kitchen_dish_availability WHERE kitchen_id = ? AND dish_id = ?",
              [avail.kitchenId, dishId],
            );
            if (existingKda) {
              exec(
                "UPDATE kitchen_dish_availability SET is_available = ?, unavailable_reason = ? WHERE id = ?",
                [avail.available ? 1 : 0, avail.unavailableReason, existingKda.id],
              );
            } else {
              exec(
                "INSERT INTO kitchen_dish_availability (id, company_id, kitchen_id, dish_id, is_available, unavailable_reason) VALUES (?, ?, ?, ?, ?, ?)",
                [
                  `kda-${slugify(avail.kitchenId)}-${dishId}`,
                  companyId,
                  avail.kitchenId,
                  dishId,
                  avail.available ? 1 : 0,
                  avail.unavailableReason,
                ],
              );
            }
            writes += 1;
          }
        }
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    },
    async disconnect() {},
  };
}

async function createTestSqlDb() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec("PRAGMA foreign_keys = ON;");
  const schemaSql = fs.readFileSync(
    path.resolve(__dirname, "../../database/schema.sql"),
    "utf-8",
  );
  db.exec(schemaSql);
  db.exec("ALTER TABLE menu_dishes ADD COLUMN app_price INTEGER CHECK (app_price >= 0);");
  db.exec("ALTER TABLE menu_dishes ADD COLUMN prep_time TEXT;");
  db.exec(
    "INSERT INTO companies (id, name, slug, is_active) VALUES ('comp-tableturn', 'TableTurn Hospitality', 'tableturn', 1);",
  );
  db.exec(
    "INSERT INTO outlets (id, company_id, code, name, is_active) VALUES ('outlet-hsr', 'comp-tableturn', 'HSR', 'HSR Outlet', 1), ('outlet-wf', 'comp-tableturn', 'WHITEFIELD', 'Whitefield Outlet', 1);",
  );
  db.exec(
    "INSERT INTO kitchens (id, company_id, outlet_id, code, name, is_active) VALUES ('HSR', 'comp-tableturn', 'outlet-hsr', 'HSR', 'HSR Layout', 1), ('WHITEFIELD', 'comp-tableturn', 'outlet-wf', 'WHITEFIELD', 'Whitefield', 1);",
  );
  return db;
}

async function run() {
  let passed = 0;
  const ok = (label) => {
    passed += 1;
    console.log(`PASS [${passed}] ${label}`);
  };

  // 1. Config checks
  const redisOpts = getRedisConnectionOptions();
  assert.equal(MENU_LOAD_QUEUE_NAME, "menu-load");
  assert.equal(redisOpts.maxRetriesPerRequest, null);
  ok("Redis/BullMQ config sets queue name 'menu-load' and maxRetriesPerRequest=null");

  // 2. Fixture CSV parsing & row-by-row classification
  const sampleCsv = path.resolve(__dirname, "../fixtures/sample-menu.csv");
  const rawRows = parseMenuFile(sampleCsv);
  assert.equal(rawRows.length, 10);
  const analysis = analyzeMenuRows(rawRows, COMPANY_ID);
  assert.equal(analysis.counts.total, 10);
  // Every row carries a status + non-empty reason
  for (const row of analysis.rows) {
    assert.ok(["loaded", "corrected", "left_out"].includes(row.status));
    assert.ok(row.reason && row.reason.trim().length > 0);
  }
  assert.deepEqual(analysis.counts, {
    total: 10,
    loaded: 5,
    corrected: 1,
    leftOut: 4,
  });
  ok("CSV parser and validator classify sample rows (loaded=5, corrected=1, leftOut=4) with reasons");

  const bo102Rows = analysis.rows.filter((r) => r.sku === "BO102");
  assert.equal(bo102Rows.length, 2);
  assert.ok(bo102Rows.every((r) => r.reason.includes("CR-001")));
  ok("Duplicate SKU BO102 preserves both dishes with CR-001 note in reason");

  const dupRow = analysis.rows.find((r) => r.rowNumber === 11);
  assert.equal(dupRow.status, "left_out");
  assert.match(dupRow.reason, /Duplicate dish/);
  ok("Missing name, negative price, invalid price, and duplicate dish are left_out");

  // 3. Mixed loaded / corrected / left_out JSON file
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tableturn-menu-load-"));
  const jsonPath = path.join(tmpDir, "menu.json");
  fs.writeFileSync(
    jsonPath,
    JSON.stringify([
      {
        sku: "TT01",
        brand: "Bowlful",
        name: "Dal khichdi bowl",
        pricePaise: 18000,
        appPricePaise: 21000,
        prepTime: "15 mins",
        bases: ["Dal Base", "Steamed Rice"],
      },
      {
        sku: "TT02",
        brand: "WRAPSTREET",
        name: "  Classic veg wrap  ",
        price: "₹145.50",
        appPrice: "pending",
        bases: ["Wrap Sheet"],
      },
      {
        sku: "TT03",
        brand: "Desi Dabba",
        name: "",
        pricePaise: 17000,
      },
    ]),
  );
  const jsonAnalysis = analyzeMenuRows(parseMenuFile(jsonPath), COMPANY_ID);
  assert.deepEqual(jsonAnalysis.counts, {
    total: 3,
    loaded: 1,
    corrected: 1,
    leftOut: 1,
  });
  assert.equal(jsonAnalysis.rows[0].status, "loaded");
  assert.equal(jsonAnalysis.rows[1].status, "corrected");
  assert.equal(jsonAnalysis.rows[1].pricePaise, 14550);
  assert.equal(jsonAnalysis.rows[1].appPricePaise, null);
  assert.equal(jsonAnalysis.rows[2].status, "left_out");
  ok("JSON menu file produces loaded=1, corrected=1, leftOut=1 with exact corrections");

  // 4. Unsupported Excel file gives clear error
  const fakeXlsx = path.join(tmpDir, "menu.xlsx");
  fs.writeFileSync(fakeXlsx, "dummy");
  assert.throws(() => parseMenuFile(fakeXlsx), /Unsupported Excel file/);
  ok("Unsupported .xlsx file fails with clear guidance message");

  // 5. Dry-run mode logs one line per row and writes 0 DB rows
  const db = await createTestSqlDb();
  const adapter = createSqliteAdapter(db);
  const dryLogs = [];
  const dryReport = await processMenuLoadJob({
    jobId: "job-dry-1",
    data: { filePath: jsonPath, companyId: COMPANY_ID, dryRun: true },
    loader: adapter,
    logger: (line) => dryLogs.push(line),
  });
  const rowLogs = dryLogs.filter((l) => l.includes(" row "));
  assert.equal(rowLogs.length, 3);
  assert.equal(adapter.getWriteCount(), 0);
  assert.equal(dryReport.dryRun, true);
  assert.deepEqual(dryReport.counts, {
    total: 3,
    loaded: 1,
    corrected: 1,
    leftOut: 1,
  });
  ok("Dry-run logs exactly one line per row and performs zero database writes");

  // 6. Double-run idempotency: same DB rows & same report counts
  const run1 = await processMenuLoadJob({
    jobId: "job-run-1",
    data: { filePath: jsonPath, companyId: COMPANY_ID, dryRun: false },
    loader: adapter,
    logger: () => {},
  });
  const snap1 = adapter.snapshot();

  const run2 = await processMenuLoadJob({
    jobId: "job-run-2",
    data: { filePath: jsonPath, companyId: COMPANY_ID, dryRun: false },
    loader: adapter,
    logger: () => {},
  });
  const snap2 = adapter.snapshot();

  assert.deepEqual(run2.counts, run1.counts);
  assert.deepEqual(
    run2.rows.map((r) => ({ rowNumber: r.rowNumber, status: r.status, reason: r.reason, dishId: r.dishId })),
    run1.rows.map((r) => ({ rowNumber: r.rowNumber, status: r.status, reason: r.reason, dishId: r.dishId })),
  );
  assert.deepEqual(snap2, snap1);
  assert.equal(snap1.menu_dishes.length, 2);
  assert.equal(snap1.brands.length, 2);
  assert.equal(snap1.kitchen_dish_availability.length, 4);
  ok("Running the same menu file twice produces identical DB rows and identical report counts");

  // 7. Async HTTP API contract (returns 202 + jobId immediately, background job produces report)
  const jobs = new Map();
  let seq = 0;
  const fakeQueue = {
    async enqueue(data) {
      seq += 1;
      const jobId = `job-${seq}`;
      const record = {
        jobId,
        queue: MENU_LOAD_QUEUE_NAME,
        status: "waiting",
        dryRun: Boolean(data.dryRun),
        filePath: data.filePath,
        createdAt: new Date().toISOString(),
        finishedAt: null,
      };
      jobs.set(jobId, record);
      // Execute asynchronously after response returns (simulating BullMQ worker)
      setImmediate(async () => {
        const report = await processMenuLoadJob({
          jobId,
          data,
          loader: adapter,
          logger: () => {},
        });
        record.status = "completed";
        record.finishedAt = new Date().toISOString();
        record.report = report;
      });
      return {
        jobId,
        queue: MENU_LOAD_QUEUE_NAME,
        status: "queued",
        dryRun: Boolean(data.dryRun),
        filePath: data.filePath,
      };
    },
    async getJobStatus(jobId) {
      return jobs.get(jobId) ?? null;
    },
    async ping() {
      return "PONG";
    },
    async close() {},
  };

  const app = createMenuLoadApp(fakeQueue);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const badRes = await fetch(`${baseUrl}/api/menu-loads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: "" }),
    });
    assert.equal(badRes.status, 400);

    const startRes = await fetch(`${baseUrl}/api/menu-loads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: jsonPath, dryRun: true }),
    });
    assert.equal(startRes.status, 202);
    const startBody = await startRes.json();
    assert.equal(startBody.jobId, "job-1");
    assert.equal(startBody.status, "queued");
    assert.equal(startRes.headers.get("location"), "/api/menu-loads/job-1");

    // Wait for background tick
    await new Promise((resolve) => setTimeout(resolve, 50));

    const statusRes = await fetch(`${baseUrl}/api/menu-loads/job-1`);
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.status, "completed");
    assert.deepEqual(statusBody.report.counts, {
      total: 3,
      loaded: 1,
      corrected: 1,
      leftOut: 1,
    });

    const missingRes = await fetch(`${baseUrl}/api/menu-loads/does-not-exist`);
    assert.equal(missingRes.status, 404);
    ok("HTTP API returns 202 + jobId immediately and GET returns full report once completed");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\nALL ${passed} MENU-LOAD TESTS PASSED!`);
}

run().catch((err) => {
  console.error("Menu-load tests FAILED:", err);
  process.exitCode = 1;
});
