import { DEFAULT_COMPANY_ID } from "./config";
import type { MenuLoadPersistenceAdapter } from "./loader";
import { parseMenuFile, resolveMenuFilePath } from "./parser";
import type { MenuLoadJobData, MenuLoadReport } from "./types";
import { analyzeMenuRows } from "./validator";

export interface ProcessMenuLoadOptions {
  jobId: string;
  data: MenuLoadJobData;
  loader?: MenuLoadPersistenceAdapter;
  logger?: (line: string) => void;
}

/**
 * Core background job processor used by the BullMQ worker.
 * - Reads the menu file (.csv / .json)
 * - Logs one structured line per row
 * - When dryRun is false, persists valid rows idempotently via loader
 * - Returns the complete row-by-row report with summary counts
 */
export async function processMenuLoadJob(
  options: ProcessMenuLoadOptions,
): Promise<MenuLoadReport> {
  const { jobId, data, loader, logger = console.log } = options;
  const companyId = data.companyId || DEFAULT_COMPANY_ID;
  const dryRun = Boolean(data.dryRun);
  const filePath = resolveMenuFilePath(data.filePath);

  const rawRows = parseMenuFile(filePath);
  const analysis = analyzeMenuRows(rawRows, companyId);

  const modeTag = dryRun ? "dry-run" : "apply";
  for (const row of analysis.rows) {
    const label = [row.brand, row.name].filter(Boolean).join(" / ") || "(missing identity)";
    const skuTag = row.sku ? ` [sku:${row.sku}]` : "";
    logger(
      `[menu-load:${jobId}] [${modeTag}] row ${row.rowNumber} [${row.status}]${skuTag} ${label} — ${row.reason}`,
    );
  }

  if (!dryRun) {
    if (!loader) {
      throw new Error("A persistence loader is required when dryRun is false.");
    }
    await loader.persist(companyId, analysis.persistableRows);
  }

  const report: MenuLoadReport = {
    jobId,
    filePath,
    companyId,
    dryRun,
    generatedAt: new Date().toISOString(),
    counts: analysis.counts,
    rows: analysis.rows,
  };

  logger(
    `[menu-load:${jobId}] [${modeTag}] summary total=${report.counts.total} loaded=${report.counts.loaded} corrected=${report.counts.corrected} leftOut=${report.counts.leftOut}`,
  );

  return report;
}
