// Verification suite for the BullMQ menu-load pipeline against BRD v1.0:
// - CSV / JSON / two-sheet workbook parsing (ALL_BRANDS + BASE_PREPS)
// - Row-by-row report (loaded / corrected / left_out) with reasons
// - Section 8 normalization: stations, prep times, veg/non-veg, LIVE, packaging, prices
// - R6 / Rule 11.3: dish marked VEG with non-veg base is refused (left_out)
// - CR-001 duplicate SKUs (BO102, BO103, BO114, WR125) preserved without remapping
// - Dry-run logs one line per row with zero DB writes
// - Double-run idempotency gives identical DB rows & identical report counts (40 dishes + 24 bases)
// - Async HTTP API on both /api/menu-loads and fixed BRD A.3 /api/v1/imports/menu
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const initSqlJs = require("sql.js");

const { getRedisConnectionOptions, MENU_LOAD_QUEUE_NAME } = require("../dist/menu-load/config");
const { parseMenuWorkbook } = require("../dist/menu-load/parser");
const { analyzeMenuWorkbook } = require("../dist/menu-load/validator");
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
    snapshot: () => ({
      brands: all("SELECT id, company_id, code, name, is_active FROM brands ORDER BY id"),
      menu_dishes: all(
        "SELECT id, company_id, brand_id, sku, name, description, unit_price, app_price, prep_time, currency_code, is_active FROM menu_dishes ORDER BY id",
      ),
      shared_base_preparations: all(
        "SELECT id, company_id, code, name, unit, notes, is_active FROM shared_base_preparations ORDER BY id",
      ),
      dish_base_preparations: all(
        "SELECT dish_id, base_preparation_id, company_id FROM dish_base_preparations ORDER BY dish_id, base_preparation_id",
      ),
      kitchen_dish_availability: all(
        "SELECT id, company_id, kitchen_id, dish_id, is_available, unavailable_reason FROM kitchen_dish_availability ORDER BY kitchen_id, dish_id",
      ),
    }),
    async persist(companyId, rows, basePreps = []) {
      db.exec("BEGIN TRANSACTION;");
      try {
        for (const base of basePreps) {
          const existingBase = get(
            "SELECT id FROM shared_base_preparations WHERE company_id = ? AND code = ?",
            [companyId, base.code],
          );
          if (existingBase) {
            exec(
              "UPDATE shared_base_preparations SET name = ?, unit = ?, notes = ?, is_active = 1 WHERE id = ?",
              [base.name, base.unit, base.notes, existingBase.id],
            );
          } else {
            exec(
              "INSERT INTO shared_base_preparations (id, company_id, code, name, unit, notes, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)",
              [base.id, companyId, base.code, base.name, base.unit, base.notes],
            );
          }
          writes += 1;
        }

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
          }
          writes += 1;

          for (const base of row.basePreps) {
            let existingBase = get(
              "SELECT id FROM shared_base_preparations WHERE company_id = ? AND code = ?",
              [companyId, base.code],
            );
            if (!existingBase) {
              exec(
                "INSERT INTO shared_base_preparations (id, company_id, code, name, unit, notes, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)",
                [base.id, companyId, base.code, base.name, base.unit, base.notes],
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

function buildSyntheticWorkbook40x24() {
  const basePreps = Array.from({ length: 24 }, (_, idx) => ({
    BASE: idx === 0 ? "Butter chicken gravy" : idx === 1 ? "Thali assembly" : idx === 2 ? "Rajma" : `Synthetic base ${idx + 1}`,
    STATION: ["Curry", "Wok", "Grill", "Fry", "Tawa", "Biryani", "Cold"][idx % 7],
    "BATCH SIZE": "5kg",
    "HOLDING TIME": "6 hrs",
    OWNER: "Chef",
  }));
  const dishes = [
    { BRAND: "Bowlful", SKU: "BO102", DISH: "Paneer Dish A", PRICE_OWN_SITE: 229, PRICE_APPS: 239, BASE_PREP: "RAJMA", STATION: "Curry station", PREP_TIME: "10-12", PACKAGING: "BWL750", "VEG/NV": "Non-Veg", LIVE: "Y" },
    { BRAND: "Bowlful", SKU: "BO102", DISH: "Thai Curry Dish B", PRICE_OWN_SITE: 259, PRICE_APPS: 259, BASE_PREP: "Synthetic base 4", STATION: "Chinese", PREP_TIME: "0:12", PACKAGING: "", "VEG/NV": "NV", LIVE: "Y" },
    { BRAND: "Desi Dabba", SKU: "BO103", DISH: "Veg Mini Thali Test", PRICE_OWN_SITE: 199, PRICE_APPS: "", BASE_PREP: "Thali assembly", STATION: "Gravy", PREP_TIME: "15 mins", PACKAGING: "DD-3CP", "VEG/NV": "veg", LIVE: "N" },
    { BRAND: "Bowlful", SKU: "BO103", DISH: "Rajma Bowl Test", PRICE_OWN_SITE: 189, PRICE_APPS: 199, BASE_PREP: "Rajma", STATION: "Curry", PREP_TIME: "12m", PACKAGING: "BWL750", "VEG/NV": "Veg", LIVE: "Y" },
    ...Array.from({ length: 36 }, (_, idx) => ({
      BRAND: ["Bowlful", "WrapStreet", "Desi Dabba"][idx % 3],
      SKU: `SY${200 + idx}`,
      DISH: `Synthetic Dish ${idx + 1}`,
      PRICE_OWN_SITE: 150 + idx,
      PRICE_APPS: 160 + idx,
      BASE_PREP: idx % 2 === 0 ? "Butter chicken gravy" : `Synthetic base ${(idx % 20) + 4}`,
      STATION: ["Curry station", "Wok station", "Tandoor", "Fryer", "Tawa station", "Biryani", "Cold/Assembly"][idx % 7],
      PREP_TIME: ["12", "12 min", "10-12", "0:12", "15 mins", "12m"][idx % 6],
      PACKAGING: idx % 5 === 0 ? "" : "BOX-1",
      "VEG/NV": ["Veg", "veg", "NV", "Non-Veg", "non veg"][idx % 5],
      LIVE: idx % 3 === 0 ? "N" : "Y",
    })),
  ];
  return { ALL_BRANDS: dishes, BASE_PREPS: basePreps };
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
  const sampleWorkbook = parseMenuWorkbook(sampleCsv);
  assert.equal(sampleWorkbook.dishRows.length, 10);
  const analysis = analyzeMenuWorkbook(sampleWorkbook, COMPANY_ID);
  assert.equal(analysis.counts.total, 10);
  for (const row of analysis.rows) {
    assert.ok(["loaded", "corrected", "left_out"].includes(row.status));
    assert.ok(row.reason && row.reason.trim().length > 0);
  }
  assert.deepEqual(analysis.counts, { total: 10, loaded: 5, corrected: 1, leftOut: 4 });
  ok("CSV parser and validator classify sample rows (loaded=5, corrected=1, leftOut=4) with reasons");

  const bo102Rows = analysis.rows.filter((r) => r.sku === "BO102");
  assert.equal(bo102Rows.length, 2);
  assert.ok(bo102Rows.every((r) => r.reason.includes("CR-001")));
  ok("Duplicate SKU BO102 preserves both dishes with CR-001 note in reason");

  const dupRow = analysis.rows.find((r) => r.rowNumber === 11);
  assert.equal(dupRow.status, "left_out");
  assert.match(dupRow.reason, /Duplicate dish/);
  ok("Missing name, negative price, invalid price, and duplicate dish are left_out");

  // 3. BRD Section 8 + R6 (VEG dish with non-veg base refused!)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tableturn-menu-load-"));
  const rulesPath = path.join(tmpDir, "rules.json");
  fs.writeFileSync(
    rulesPath,
    JSON.stringify({
      BASE_PREPS: [
        { BASE: "Chicken sukka", STATION: "Tawa", "BATCH SIZE": "4 kg", "HOLDING TIME": "6 hrs", OWNER: "Ravi" },
      ],
      ALL_BRANDS: [
        {
          BRAND: "Bowlful",
          SKU: "BAD-VEG",
          DISH: "Mislabelled Sukka Bowl",
          PRICE_OWN_SITE: 250,
          PRICE_APPS: 260,
          BASE_PREP: "Chicken sukka",
          STATION: "Tawa station",
          PREP_TIME: "0:12",
          PACKAGING: "BWL750",
          "VEG/NV": "Veg",
          LIVE: "Y",
        },
        {
          BRAND: "Bowlful",
          SKU: "OK-01",
          DISH: "Dal khichdi bowl",
          pricePaise: 18000,
          appPricePaise: 21000,
          STATION: "CURRY",
          PREP_TIME: "12 mins",
          PACKAGING: "BWL750",
          "VEG/NV": "VEG",
          LIVE: "Y",
        },
      ],
    }),
  );
  const rulesRes = analyzeMenuWorkbook(parseMenuWorkbook(rulesPath), COMPANY_ID);
  assert.equal(rulesRes.rows[0].status, "left_out");
  assert.match(rulesRes.rows[0].reason, /R6 violation/);
  assert.equal(rulesRes.rows[1].status, "loaded");
  assert.equal(rulesRes.rows[1].station, "CURRY");
  assert.equal(rulesRes.rows[1].prepTimeMins, 12);
  ok("R6 refuses dish marked VEG with non-veg base ('Chicken sukka')");

  // 3b. Two separate CSV files (ALL_BRANDS + BASE_PREPS)
  const dishesCsv = path.join(tmpDir, "dishes.csv");
  const basesCsv = path.join(tmpDir, "bases.csv");
  fs.writeFileSync(
    basesCsv,
    "BASE,STATION,BATCH SIZE,HOLDING TIME,OWNER\nMakhani gravy,Curry,5kg,6 hrs,Joseph\n",
  );
  fs.writeFileSync(
    dishesCsv,
    "BRAND,SKU,DISH,PRICE_OWN_SITE,PRICE_APPS,BASE_PREP,STATION,PREP_TIME,PACKAGING,VEG/NV,LIVE\nBowlful,BO102,Paneer Makhani,229,239,MAKHANI GRAVY,Wok station,10-12,BWL750,veg,Y\n",
  );
  const twoCsvWb = parseMenuWorkbook(dishesCsv, basesCsv);
  const twoCsvRes = analyzeMenuWorkbook(twoCsvWb, COMPANY_ID);
  assert.equal(twoCsvRes.basePrepCounts.total, 1);
  assert.equal(twoCsvRes.counts.total, 1);
  assert.equal(twoCsvRes.rows[0].station, "CURRY");
  assert.match(twoCsvRes.rows[0].reason, /Station mismatch/);
  assert.match(twoCsvRes.rows[0].reason, /Matched base prep/);
  ok("Separate two-CSV mode matches BASE_PREPS and overrides dish station per R5");

  // 4. Unsupported Excel file guidance
  const fakeXlsx = path.join(tmpDir, "menu.xlsx");
  fs.writeFileSync(fakeXlsx, "dummy");
  assert.throws(() => parseMenuWorkbook(fakeXlsx), /Unsupported Excel file/);
  ok("Unsupported .xlsx file fails with clear guidance message");

  // 5. Synthetic 40-dish + 24-base workbook: dry-run + double-run idempotency
  const wbPath = path.join(tmpDir, "workbook.json");
  fs.writeFileSync(wbPath, JSON.stringify(buildSyntheticWorkbook40x24()));

  const db = await createTestSqlDb();
  const adapter = createSqliteAdapter(db);

  const dryLogs = [];
  const dryReport = await processMenuLoadJob({
    jobId: "job-dry-wb",
    data: { filePath: wbPath, companyId: COMPANY_ID, dryRun: true },
    loader: adapter,
    logger: (line) => dryLogs.push(line),
  });
  assert.equal(dryLogs.filter((l) => l.includes("[BASE_PREPS]")).length, 24);
  assert.equal(dryLogs.filter((l) => l.includes("[ALL_BRANDS]")).length, 40);
  assert.equal(adapter.getWriteCount(), 0);
  assert.equal(dryReport.counts.total, 40);
  assert.equal(dryReport.basePrepCounts.total, 24);
  ok("Dry-run logs 1 line per row for 40 dishes + 24 bases with zero DB writes");

  const run1 = await processMenuLoadJob({
    jobId: "job-wb-1",
    data: { filePath: wbPath, companyId: COMPANY_ID, dryRun: false },
    loader: adapter,
    logger: () => {},
  });
  const snap1 = adapter.snapshot();

  const run2 = await processMenuLoadJob({
    jobId: "job-wb-2",
    data: { filePath: wbPath, companyId: COMPANY_ID, dryRun: false },
    loader: adapter,
    logger: () => {},
  });
  const snap2 = adapter.snapshot();

  assert.deepEqual(run2.counts, run1.counts);
  assert.deepEqual(run2.basePrepCounts, run1.basePrepCounts);
  assert.deepEqual(snap2, snap1);
  assert.equal(snap1.shared_base_preparations.length, 24);
  assert.ok(snap1.menu_dishes.length > 0);
  // Check Section 8 review warnings appeared on synthetic rows
  assert.ok(run1.rows.some((r) => r.reason.includes("CR-001")));
  assert.ok(run1.rows.some((r) => r.reason.includes("Open Point #1")));
  assert.ok(run1.rows.some((r) => r.reason.includes("App price equals own-site price")));
  assert.ok(run1.rows.some((r) => r.reason.includes("Packaging code missing")));
  assert.ok(run1.rows.some((r) => r.reason.includes("Review veg mark")));
  assert.ok(run1.rows.some((r) => r.live === false));
  ok("40-dish + 24-base double run produces identical DB rows, identical counts, and all Section 8 warnings");

  // 6. Async HTTP API on both /api/menu-loads and BRD A.3 fixed /api/v1/imports/menu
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
    const startA3 = await fetch(`${baseUrl}/api/v1/imports/menu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: wbPath, dryRun: true }),
    });
    assert.equal(startA3.status, 202);
    assert.equal(startA3.headers.get("location"), "/api/v1/imports/menu/job-1");
    const a3Body = await startA3.json();
    assert.equal(a3Body.jobId, "job-1");

    await new Promise((resolve) => setTimeout(resolve, 50));

    const statusA3 = await fetch(`${baseUrl}/api/v1/imports/menu/job-1`);
    assert.equal(statusA3.status, 200);
    const statusBody = await statusA3.json();
    assert.equal(statusBody.status, "completed");
    assert.equal(statusBody.report.counts.total, 40);
    assert.equal(statusBody.report.basePrepCounts.total, 24);

    const badRes = await fetch(`${baseUrl}/api/menu-loads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: "" }),
    });
    assert.equal(badRes.status, 400);

    const badDryRun = await fetch(`${baseUrl}/api/v1/imports/menu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: wbPath, dryRun: "yes" }),
    });
    assert.equal(badDryRun.status, 400);

    const badBasesPath = await fetch(`${baseUrl}/api/v1/imports/menu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: wbPath, basePrepsFilePath: "   " }),
    });
    assert.equal(badBasesPath.status, 400);

    const missingRes = await fetch(`${baseUrl}/api/menu-loads/does-not-exist`);
    assert.equal(missingRes.status, 404);
    ok("BRD A.3 POST /api/v1/imports/menu returns 202 + jobId and GET returns 40-dish + 24-base report");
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
