import path from "node:path";
import type { ConnectionOptions } from "bullmq";
import type { KitchenId } from "./types";

export const MENU_LOAD_QUEUE_NAME = "menu-load";
export const MENU_LOAD_JOB_NAME = "load-menu-file";
export const DEFAULT_COMPANY_ID = process.env.COMPANY_ID || "comp-tableturn";
export const DEFAULT_KITCHENS: readonly KitchenId[] = ["HSR", "WHITEFIELD"];
export const DEFAULT_MENU_LOAD_PORT = Number(
  process.env.MENU_LOAD_PORT || 3004,
);
export const MAX_IMPORT_FILE_BYTES = Number(
  process.env.MENU_IMPORT_MAX_BYTES || 2 * 1024 * 1024,
);

export function getApprovedImportDir(): string {
  return path.resolve(
    process.env.MENU_IMPORT_DIR || path.resolve(__dirname, "../../fixtures"),
  );
}

export function getAllowedOrigins(): Set<string> {
  const extra = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return new Set(
    [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:3003",
      "http://127.0.0.1:3003",
      "http://localhost:3004",
      "http://127.0.0.1:3004",
      process.env.FRONTEND_ORIGIN,
      ...extra,
    ].filter((v): v is string => Boolean(v)),
  );
}

export function getRedisConnectionOptions(): ConnectionOptions {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (redisUrl) {
    const parsed = new URL(redisUrl);
    const dbSegment = parsed.pathname.replace(/^\//, "");
    const db = dbSegment ? Number(dbSegment) : 0;
    const isTls = parsed.protocol === "rediss:";

    return {
      host: parsed.hostname || "127.0.0.1",
      port: Number(parsed.port || 6379),
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      db: Number.isInteger(db) && db >= 0 ? db : 0,
      maxRetriesPerRequest: null,
      ...(isTls ? { tls: {} } : {}),
    };
  }

  return {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT || 6379),
    username: process.env.REDIS_USERNAME || undefined,
    password: process.env.REDIS_PASSWORD || undefined,
    db: Number(process.env.REDIS_DB || 0),
    maxRetriesPerRequest: null,
  };
}
