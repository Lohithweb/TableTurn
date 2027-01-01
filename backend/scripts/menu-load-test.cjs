// Verification suite for the hardened BullMQ menu-load pipeline:
// - CSV / JSON / two-sheet workbook parsing (ALL_BRANDS + BASE_PREPS)
// - Row-by-row report (loaded / corrected / left_out) with reasons
// - Section 8 normalization & R6 / CR-001 rules
// - Kitchen station mappings remain validation/report-only (no station= in DB notes)
// - BasePrep / brand / dish non-overwrite protection
// - Path traversal, symlink escape, null-byte, and file-size security checks
// - Fail-closed auth, ADMINISTRATOR RBAC, tenant isolation (404), and CORS allowlist
// - Double-run idempotency (40 dishes + 24 bases)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const initSqlJs = require("sql.js");

const {
  MENU_LOAD_QUEUE_NAME,
  MAX_IMPORT_FILE_BYTES,
  getRedisConnectionOptions,
} = require("../dist/menu-load/config");
const {
  ImportPathError,
  parseMenuWorkbook,
  resolveApprovedMenuFilePath,
  toSafeDisplayPath,
} = require("../dist/menu-load/parser");
const { analyzeMenuWorkbook } = require("../dist/menu-load/validator");
const { processMenuLoadJob } = require("../dist/menu-load/processor");
const { createMenuLoadApp } = require("../dist/menu-load/server");

const COMPANY_ID = "comp-tableturn";
const TEST_TOKEN = "test-admin-secret-token";
const FIXTURES_DIR = path.resolve(__dirname, "../fixtures");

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
    // Mirrors loader.ts non-destructive insert-only behavior (update: {})
    async persist(companyId, rows, basePreps = []) {
      const preservedWarnings = [];
      db.exec("BEGIN TRANSACTION;");
      try {
        const ensureBase = (base, checkDrift) => {
          const existing = get(
            "SELECT id, code, name, unit, notes FROM shared_base_preparations WHERE company_id = ? AND code = ?",
            [companyId, base.code],
          );
          if (existing) {
            if (checkDrift) {
              const diffs = [];
              if (existing.name !== base.name) diffs.push("name");
              if (existing.unit !== base.unit) diffs.push("unit");
              if ((existing.notes ?? null) !== (base.notes ?? null)) diffs.push("notes");
              if (diffs.length > 0) {
                preservedWarnings.push(
                  `Preserved existing BasePrep '${existing.code}' (differs in: ${diffs.join(", ")}).`,
                );
              }
            }
            return existing.id;
          }
          exec(
            "INSERT INTO shared_base_preparations (id, company_id, code, name, unit, notes, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)",
            [base.id, companyId, base.code, base.name, base.unit, base.notes],
          );
          writes += 1;
          return base.id;
        };

        for (const base of basePreps) {
          ensureBase(base, true);
        }

        for (const row of rows) {
          let brand = get(
            "SELECT id, is_active FROM brands WHERE company_id = ? AND name = ?",
            [companyId, row.brandName],
          );
          if (!brand) {
            brand = get(
              "SELECT id, is_active FROM brands WHERE company_id = ? AND code = ?",
              [companyId, row.brandCode],
            );
          }
          if (brand) {
            if (!brand.is_active) {
              preservedWarnings.push(
                `Preserved inactive brand '${row.brandName}' without reactivating.`,
              );
            }
          } else {
            exec(
              "INSERT INTO brands (id, company_id, code, name, is_active) VALUES (?, ?, ?, ?, 1)",
              [row.brandId, companyId, row.brandCode, row.brandName],
            );
            brand = { id: row.brandId, is_active: 1 };
            writes += 1;
          }

          const existingDish = get(
            "SELECT id, sku, unit_price, app_price, prep_time FROM menu_dishes WHERE company_id = ? AND brand_id = ? AND name = ?",
            [companyId, brand.id, row.name],
          );
          let dishId;
          if (existingDish) {
            const diffs = [];
            if ((existingDish.sku ?? null) !== (row.sku ?? null)) diffs.push("sku");
            if (existingDish.unit_price !== row.pricePaise) diffs.push("unit_price");
            if ((existingDish.app_price ?? null) !== (row.appPricePaise ?? null)) {
              diffs.push("app_price");
            }
            if ((existingDish.prep_time ?? null) !== (row.prepTime ?? null)) {
              diffs.push("prep_time");
            }
            if (diffs.length > 0) {
              preservedWarnings.push(
                `Preserved existing dish '${row.brandName} / ${row.name}' (differs in: ${diffs.join(", ")}).`,
              );
            }
            dishId = existingDish.id;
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
            const baseId = ensureBase(base, false);
            const existingLink = get(
              "SELECT dish_id FROM dish_base_preparations WHERE dish_id = ? AND base_preparation_id = ?",
              [dishId, baseId],
            );
            if (!existingLink) {
              exec(
                "INSERT INTO dish_base_preparations (dish_id, base_preparation_id, company_id) VALUES (?, ?, ?)",
                [dishId, baseId, companyId],
              );
              writes += 1;
            }
          }

          for (const avail of row.availability) {
            const existingKda = get(
              "SELECT id FROM kitchen_dish_availability WHERE kitchen_id = ? AND dish_id = ?",
              [avail.kitchenId, dishId],
            );
            if (!existingKda) {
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
              writes += 1;
            }
          }
        }
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
      return { preservedWarnings };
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
  const sampleWorkbook = parseMenuWorkbook("sample-menu.csv", undefined, FIXTURES_DIR);
  assert.equal(sampleWorkbook.dishRows.length, 10);
  const analysis = analyzeMenuWorkbook(sampleWorkbook, COMPANY_ID);
  assert.deepEqual(analysis.counts, { total: 10, loaded: 5, corrected: 1, leftOut: 4 });
  for (const row of analysis.rows) {
    assert.ok(["loaded", "corrected", "left_out"].includes(row.status));
    assert.ok(row.reason && row.reason.trim().length > 0);
  }
  ok("CSV parser and validator classify sample rows (loaded=5, corrected=1, leftOut=4) with reasons");

  const bo102Rows = analysis.rows.filter((r) => r.sku === "BO102");
  assert.equal(bo102Rows.length, 2);
  assert.ok(bo102Rows.every((r) => r.reason.includes("CR-001")));
  assert.match(analysis.rows.find((r) => r.rowNumber === 11).reason, /Duplicate dish/);
  ok("Duplicate SKU BO102 preserved (CR-001) and duplicate dish row left_out");

  // 3. Security checks (approved dir, path traversal, null bytes, symlink, size cap)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tableturn-menu-load-"));
  const approvedDir = path.join(tmpDir, "approved");
  const outsideDir = path.join(tmpDir, "outside");
  fs.mkdirSync(approvedDir);
  fs.mkdirSync(outsideDir);
  const outsideSecret = path.join(outsideDir, "secret.json");
  fs.writeFileSync(outsideSecret, "[]");

  assert.throws(
    () => resolveApprovedMenuFilePath("../outside/secret.json", approvedDir),
    ImportPathError,
  );
  assert.throws(
    () => resolveApprovedMenuFilePath(outsideSecret, approvedDir),
    ImportPathError,
  );
  assert.throws(
    () => resolveApprovedMenuFilePath("sample.csv\0.json", approvedDir),
    ImportPathError,
  );

  // Oversized file check
  const bigFile = path.join(approvedDir, "huge.csv");
  fs.writeFileSync(bigFile, "a".repeat(MAX_IMPORT_FILE_BYTES + 10));
  assert.throws(
    () => resolveApprovedMenuFilePath("huge.csv", approvedDir),
    /maximum allowed size/,
  );

  // Symlink escape check (skip gracefully only if Windows denies symlink creation without admin)
  const linkPath = path.join(approvedDir, "escape-link.json");
  let symlinkTested = false;
  try {
    fs.symlinkSync(outsideSecret, linkPath);
    assert.throws(
      () => resolveApprovedMenuFilePath("escape-link.json", approvedDir),
      /symlink target escapes/,
    );
    symlinkTested = true;
  } catch (err) {
    if (err.code !== "EPERM" && err.code !== "EACCES") throw err;
  }
  assert.equal(toSafeDisplayPath(path.join(approvedDir, "huge.csv"), approvedDir), "huge.csv");
  ok(
    `Approved-directory security blocks traversal, outside path, null byte, oversize${symlinkTested ? ", and symlink escape" : " (symlink skipped: OS EPERM)"}`,
  );

  // 4. R6 rejection + two-CSV station validation-only (no station= written into BasePrep notes)
  const dishesCsv = path.join(approvedDir, "dishes.csv");
  const basesCsv = path.join(approvedDir, "bases.csv");
  fs.writeFileSync(
    basesCsv,
    "BASE,STATION,BATCH SIZE,HOLDING TIME,OWNER\nMakhani gravy,Curry,5kg,6 hrs,Joseph\nChicken sukka,Tawa,4 kg,6 hrs,Ravi\n",
  );
  fs.writeFileSync(
    dishesCsv,
    [
      "BRAND,SKU,DISH,PRICE_OWN_SITE,PRICE_APPS,BASE_PREP,STATION,PREP_TIME,PACKAGING,VEG/NV,LIVE",
      "Bowlful,BO102,Paneer Makhani,229,239,MAKHANI GRAVY,Wok station,10-12,BWL750,veg,Y",
      "Bowlful,BAD-VEG,Mislabelled Sukka,250,260,Chicken sukka,Tawa station,0:12,BWL750,Veg,Y",
    ].join("\n"),
  );
  const twoCsvRes = analyzeMenuWorkbook(
    parseMenuWorkbook("dishes.csv", "bases.csv", approvedDir),
    COMPANY_ID,
  );
  assert.equal(twoCsvRes.rows[0].station, "CURRY");
  assert.match(twoCsvRes.rows[0].reason, /Station mismatch/);
  assert.equal(twoCsvRes.rows[1].status, "left_out");
  assert.match(twoCsvRes.rows[1].reason, /R6 violation/);
  // Station mapping MUST NOT be stored in BasePrep notes pending Decision 005
  assert.ok(!twoCsvRes.persistableBasePreps[0].notes.includes("station="));
  assert.match(twoCsvRes.persistableBasePreps[0].notes, /batch=5kg/);
  ok("R6 enforced, R5 station mismatch reported, and station= excluded from BasePrep DB notes");

  // 5. Unsupported .xlsx guidance
  fs.writeFileSync(path.join(approvedDir, "menu.xlsx"), "dummy");
  assert.throws(
    () => parseMenuWorkbook("menu.xlsx", undefined, approvedDir),
    /Unsupported Excel file/,
  );
  ok("Unsupported .xlsx file fails with clear guidance message");

  // 6. BasePrep, brand & dish non-overwrite protection
  const db = await createTestSqlDb();
  const adapter = createSqliteAdapter(db);
  db.exec(
    "INSERT INTO shared_base_preparations (id, company_id, code, name, unit, notes, is_active) VALUES ('base-makhani-gravy', 'comp-tableturn', 'MAKHANI_GRAVY', 'Makhani gravy', 'ml', 'Original client note', 1);",
  );
  db.exec(
    "INSERT INTO brands (id, company_id, code, name, is_active) VALUES ('brand-bowlful', 'comp-tableturn', 'BOWLFUL', 'Bowlful', 0);",
  );
  db.exec(
    "INSERT INTO menu_dishes (id, company_id, brand_id, sku, name, unit_price, app_price, prep_time, currency_code, is_active) VALUES ('dish-existing', 'comp-tableturn', 'brand-bowlful', 'ORIG-SKU', 'Paneer Makhani', 19900, 21900, '15 mins', 'INR', 1);",
  );

  const protectLogs = [];
  await processMenuLoadJob({
    jobId: "job-protect",
    data: {
      filePath: "dishes.csv",
      basePrepsFilePath: "bases.csv",
      companyId: COMPANY_ID,
      dryRun: false,
      approvedRoot: approvedDir,
    },
    loader: adapter,
    logger: (line) => protectLogs.push(line),
  });
  const snapProtect = adapter.snapshot();
  const makhani = snapProtect.shared_base_preparations.find((b) => b.code === "MAKHANI_GRAVY");
  assert.equal(makhani.unit, "ml");
  assert.equal(makhani.notes, "Original client note");
  assert.equal(snapProtect.brands.find((b) => b.id === "brand-bowlful").is_active, 0);
  const existingDish = snapProtect.menu_dishes.find((d) => d.id === "dish-existing");
  assert.equal(existingDish.sku, "ORIG-SKU");
  assert.equal(existingDish.unit_price, 19900);
  assert.ok(protectLogs.some((l) => l.includes("Preserved existing BasePrep 'MAKHANI_GRAVY'")));
  assert.ok(protectLogs.some((l) => l.includes("Preserved inactive brand 'Bowlful'")));
  assert.ok(protectLogs.some((l) => l.includes("Preserved existing dish 'Bowlful / Paneer Makhani'")));
  ok("Existing BasePrep, inactive brand, and dish rows are preserved without overwrite");

  // 7. Synthetic 40-dish + 24-base workbook: dry-run + double-run idempotency
  const wbFile = path.join(approvedDir, "workbook.json");
  fs.writeFileSync(wbFile, JSON.stringify(buildSyntheticWorkbook40x24()));

  const db2 = await createTestSqlDb();
  const adapter2 = createSqliteAdapter(db2);
  const dryLogs = [];
  const dryReport = await processMenuLoadJob({
    jobId: "job-dry-wb",
    data: { filePath: "workbook.json", companyId: COMPANY_ID, dryRun: true, approvedRoot: approvedDir },
    loader: adapter2,
    logger: (line) => dryLogs.push(line),
  });
  assert.equal(dryLogs.filter((l) => l.includes("[BASE_PREPS]")).length, 24);
  assert.equal(dryLogs.filter((l) => l.includes("[ALL_BRANDS]")).length, 40);
  assert.equal(adapter2.getWriteCount(), 0);
  assert.equal(dryReport.filePath, "workbook.json");
  ok("Dry-run logs 1 line per row (40 dishes + 24 bases), 0 DB writes, relative safe path");

  const run1 = await processMenuLoadJob({
    jobId: "job-wb-1",
    data: { filePath: "workbook.json", companyId: COMPANY_ID, dryRun: false, approvedRoot: approvedDir },
    loader: adapter2,
    logger: () => {},
  });
  const snap1 = adapter2.snapshot();
  const run2 = await processMenuLoadJob({
    jobId: "job-wb-2",
    data: { filePath: "workbook.json", companyId: COMPANY_ID, dryRun: false, approvedRoot: approvedDir },
    loader: adapter2,
    logger: () => {},
  });
  const snap2 = adapter2.snapshot();
  assert.deepEqual(run2.counts, run1.counts);
  assert.deepEqual(run2.basePrepCounts, run1.basePrepCounts);
  assert.deepEqual(snap2, snap1);
  assert.equal(snap1.shared_base_preparations.length, 24);
  ok("40-dish + 24-base double run gives identical DB rows and identical report counts");

  // 8. Auth, RBAC, tenant isolation, CORS allowlist & path safety on HTTP API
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
        companyId: data.companyId || COMPANY_ID,
        dryRun: Boolean(data.dryRun),
        filePath: data.filePath,
        createdAt: new Date().toISOString(),
        finishedAt: null,
      };
      jobs.set(jobId, record);
      setImmediate(async () => {
        const report = await processMenuLoadJob({
          jobId,
          data: { ...data, approvedRoot: approvedDir },
          loader: adapter2,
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
        companyId: record.companyId,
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

  // Seed a job belonging to another tenant to verify 404 isolation
  jobs.set("other-tenant-job", {
    jobId: "other-tenant-job",
    queue: MENU_LOAD_QUEUE_NAME,
    status: "completed",
    companyId: "comp-other-demo",
    dryRun: true,
    filePath: "workbook.json",
    createdAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
  });

  const prevToken = process.env.MENU_IMPORT_API_TOKEN;
  delete process.env.MENU_IMPORT_API_TOKEN;

  const app = createMenuLoadApp(fakeQueue, { approvedRoot: approvedDir });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Unconfigured token fails closed with 503
    const noCfg = await fetch(`${baseUrl}/api/v1/imports/menu`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filePath: "workbook.json", dryRun: true }),
    });
    assert.equal(noCfg.status, 503);

    process.env.MENU_IMPORT_API_TOKEN = TEST_TOKEN;

    // Missing/wrong token -> 401
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/imports/menu`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filePath: "workbook.json", dryRun: true }),
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/imports/menu`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer wrong-token",
          },
          body: JSON.stringify({ filePath: "workbook.json", dryRun: true }),
        })
      ).status,
      401,
    );

    // Disallowed CORS origin -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/imports/menu`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://evil.example",
            Authorization: `Bearer ${TEST_TOKEN}`,
          },
          body: JSON.stringify({ filePath: "workbook.json", dryRun: true }),
        })
      ).status,
      403,
    );

    // Cross-company POST -> 404 & cross-company GET -> 404
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/imports/menu`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${TEST_TOKEN}`,
          },
          body: JSON.stringify({
            filePath: "workbook.json",
            companyId: "comp-other-demo",
            dryRun: true,
          }),
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/imports/menu/other-tenant-job`, {
          headers: { Authorization: `Bearer ${TEST_TOKEN}` },
        })
      ).status,
      404,
    );

    // Path traversal via API -> 400
    assert.equal(
      (
        await fetch(`${baseUrl}/api/v1/imports/menu`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${TEST_TOKEN}`,
          },
          body: JSON.stringify({
            filePath: "../outside/secret.json",
            dryRun: true,
          }),
        })
      ).status,
      400,
    );

    // Valid ADMIN request -> 202 + safe relative path + GET report
    const startA3 = await fetch(`${baseUrl}/api/v1/imports/menu`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://127.0.0.1:3003",
        Authorization: `Bearer ${TEST_TOKEN}`,
      },
      body: JSON.stringify({ filePath: "workbook.json", dryRun: true }),
    });
    assert.equal(startA3.status, 202);
    const a3Body = await startA3.json();
    assert.equal(a3Body.filePath, "workbook.json");
    await new Promise((resolve) => setTimeout(resolve, 50));

    const statusRes = await fetch(`${baseUrl}/api/v1/imports/menu/${a3Body.jobId}`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.status, "completed");
    assert.equal(statusBody.report.counts.total, 40);
    assert.equal(statusBody.report.basePrepCounts.total, 24);
    ok("API enforces 503 unconfigured, 401 auth, 403 CORS, 404 tenant isolation, 400 traversal, and 202 admin import");
  } finally {
    if (prevToken === undefined) delete process.env.MENU_IMPORT_API_TOKEN;
    else process.env.MENU_IMPORT_API_TOKEN = prevToken;
    await new Promise((resolve) => server.close(resolve));
  }

  // 9. Non-ADMINISTRATOR role rejected with 403
  const nonAdminApp = createMenuLoadApp(fakeQueue, {
    approvedRoot: approvedDir,
    authenticate: () => ({ companyId: COMPANY_ID, role: "ORDER_DESK" }),
  });
  const nonAdminServer = http.createServer(nonAdminApp);
  await new Promise((resolve) => nonAdminServer.listen(0, "127.0.0.1", resolve));
  try {
    const res = await fetch(
      `http://127.0.0.1:${nonAdminServer.address().port}/api/v1/imports/menu`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: "workbook.json", dryRun: true }),
      },
    );
    assert.equal(res.status, 403);
    ok("Non-ADMINISTRATOR role ('ORDER_DESK') rejected with 403");
  } finally {
    await new Promise((resolve) => nonAdminServer.close(resolve));
    db.close();
    db2.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\nALL ${passed} MENU-LOAD TESTS PASSED!`);
}

run().catch((err) => {
  console.error("Menu-load tests FAILED:", err);
  process.exitCode = 1;
});
