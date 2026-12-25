import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database as SqlJsDatabase, type SqlValue } from "sql.js";

export type Row = Record<string, SqlValue>;

export interface DatabaseOptions {
  dbPath?: string;
  schemaPath?: string;
  seedPath?: string;
  seedOnInit?: boolean;
}

export class DatabaseClient {
  private readonly db: SqlJsDatabase;
  private readonly dbPath: string;
  private inTransaction = false;

  private constructor(db: SqlJsDatabase, dbPath: string) {
    this.db = db;
    this.dbPath = dbPath;
  }

  static async create(options: DatabaseOptions = {}): Promise<DatabaseClient> {
    const SQL = await initSqlJs();
    const dbPath =
      options.dbPath ??
      process.env.DB_PATH ??
      path.resolve(__dirname, "../data/tableturn.sqlite");
    const schemaPath =
      options.schemaPath ??
      process.env.SCHEMA_PATH ??
      path.resolve(__dirname, "../../database/schema.sql");
    const seedPath =
      options.seedPath ??
      process.env.SEED_PATH ??
      path.resolve(__dirname, "../../database/seed.sql");
    const seedOnInit =
      options.seedOnInit ?? process.env.SEED_ON_BOOT !== "false";

    let db: SqlJsDatabase;
    if (dbPath !== ":memory:" && fs.existsSync(dbPath)) {
      const fileBuffer = fs.readFileSync(dbPath);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }

    const client = new DatabaseClient(db, dbPath);
    client.exec("PRAGMA foreign_keys = ON;");

    if (!fs.existsSync(schemaPath)) {
      throw new Error(`Database schema file not found: ${schemaPath}`);
    }
    const schemaSql = fs.readFileSync(schemaPath, "utf-8");
    client.exec(schemaSql);

    if (seedOnInit) {
      if (!fs.existsSync(seedPath)) {
        throw new Error(`Database seed file not found: ${seedPath}`);
      }
      const seedSql = fs.readFileSync(seedPath, "utf-8");
      client.exec(seedSql);
    }

    client.persist();
    return client;
  }

  exec(sql: string): void {
    this.db.exec(sql);
    if (!this.inTransaction) {
      this.persist();
    }
  }

  all<T extends Row = Row>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  get<T extends Row = Row>(
    sql: string,
    params: SqlValue[] = []
  ): T | undefined {
    const rows = this.all<T>(sql, params);
    return rows[0];
  }

  run(sql: string, params: SqlValue[] = []): { changes: number } {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
    const changes = this.db.getRowsModified();
    if (!this.inTransaction) {
      this.persist();
    }
    return { changes };
  }

  transaction<T>(fn: () => T): T {
    if (this.inTransaction) {
      return fn();
    }
    this.inTransaction = true;
    this.db.exec("BEGIN TRANSACTION;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      this.inTransaction = false;
      this.persist();
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
        // Ignore rollback failure if transaction was already closed by SQLite
      }
      this.inTransaction = false;
      throw err;
    }
  }

  persist(): void {
    if (this.dbPath === ":memory:") {
      return;
    }
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const data = this.db.export();
    fs.writeFileSync(this.dbPath, Buffer.from(data));
  }

  close(): void {
    this.db.close();
  }
}
