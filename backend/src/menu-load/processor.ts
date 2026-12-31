import { DEFAULT_COMPANY_ID } from "./config";
import type { MenuLoadPersistenceAdapter } from "./loader";
import { parseMenuWorkbook, resolveMenuFilePath } from "./parser";
import type { MenuLoadJobData, MenuLoadReport } from "./types";
import { analyzeMenuWorkbook } from "./validator";

export interface ProcessMenuLoadOptions {
  jobId: string;
  data: MenuLoadJobData;
  loader?: MenuLoadPersistenceAdapter;
  logger?: (line: string) => void;
}

/**
 * Core background job processor used by the BullMQ worker.
 * - Reads ALL_BRANDS (and optional BASE_PREPS) menu file (.csv / .json)
 * - Logs one structured line per row across both sheets
 * - When dryRun is false, persists base preps and valid dishes idempotently
 * - Returns the complete row-by-row report with summary counts
 */
export async function processMenuLoadJob(
  options: ProcessMenuLoadOptions,
): Promise<MenuLoadReport> {
  const { jobId, data, loader, logger = console.log } = options;
  const companyId = data.companyId || DEFAULT_COMPANY_ID;
  const dryRun = Boolean(data.dryRun);
  const filePath = resolveMenuFilePath(data.filePath);
  const basePrepsFilePath = data.basePrepsFilePath
    ? resolveMenuFilePath(data.basePrepsFilePath)
    : undefined;

  const workbook = parseMenuWorkbook(filePath, basePrepsFilePath);
  const analysis = analyzeMenuWorkbook(workbook, companyId);

  const modeTag = dryRun ? "dry-run" : "apply";
  for (const base of analysis.basePreps) {
    const label = base.name || "(missing base name)";
    const stationTag = base.station ? ` [station:${base.station}]` : "";
    logger(
      `[menu-load:${jobId}] [${modeTag}] [BASE_PREPS] row ${base.rowNumber} [${base.status}]${stationTag} ${label} — ${base.reason}`,
    );
  }
  for (const row of analysis.rows) {
    const label = [row.brand, row.name].filter(Boolean).join(" / ") || "(missing identity)";
    const skuTag = row.sku ? ` [sku:${row.sku}]` : "";
    logger(
      `[menu-load:${jobId}] [${modeTag}] [ALL_BRANDS] row ${row.rowNumber} [${row.status}]${skuTag} ${label} — ${row.reason}`,
    );
  }

  if (!dryRun) {
    if (!loader) {
      throw new Error("A persistence loader is required when dryRun is false.");
    }
    await loader.persist(
      companyId,
      analysis.persistableRows,
      analysis.persistableBasePreps,
    );
  }

  const report: MenuLoadReport = {
    jobId,
    filePath,
    ...(basePrepsFilePath ? { basePrepsFilePath } : {}),
    companyId,
    dryRun,
    generatedAt: new Date().toISOString(),
    counts: analysis.counts,
    basePrepCounts: analysis.basePrepCounts,
    rows: analysis.rows,
    basePreps: analysis.basePreps,
  };

  logger(
    `[menu-load:${jobId}] [${modeTag}] summary dishes(total=${report.counts.total} loaded=${report.counts.loaded} corrected=${report.counts.corrected} leftOut=${report.counts.leftOut}) bases(total=${report.basePrepCounts.total} loaded=${report.basePrepCounts.loaded} corrected=${report.basePrepCounts.corrected} leftOut=${report.basePrepCounts.leftOut})`,
  );

  return report;
}
