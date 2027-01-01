import { DEFAULT_COMPANY_ID, getApprovedImportDir } from "./config";
import type { MenuLoadPersistenceAdapter } from "./loader";
import {
  parseMenuWorkbook,
  resolveApprovedMenuFilePath,
  toSafeDisplayPath,
} from "./parser";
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
 * - Enforces approved-directory path checks for ALL_BRANDS and BASE_PREPS files
 * - Logs one structured line per row across both sheets
 * - When dryRun is false, persists new records without overwriting existing client data
 * - Returns the complete row-by-row report with summary counts
 */
export async function processMenuLoadJob(
  options: ProcessMenuLoadOptions,
): Promise<MenuLoadReport> {
  const { jobId, data, loader, logger = console.log } = options;
  const companyId = data.companyId || DEFAULT_COMPANY_ID;
  const dryRun = Boolean(data.dryRun);
  const approvedRoot = data.approvedRoot || getApprovedImportDir();

  const resolvedFilePath = resolveApprovedMenuFilePath(data.filePath, approvedRoot);
  const resolvedBasesPath = data.basePrepsFilePath
    ? resolveApprovedMenuFilePath(data.basePrepsFilePath, approvedRoot)
    : undefined;
  const safeFilePath = toSafeDisplayPath(resolvedFilePath, approvedRoot);
  const safeBasesPath = resolvedBasesPath
    ? toSafeDisplayPath(resolvedBasesPath, approvedRoot)
    : undefined;

  const workbook = parseMenuWorkbook(resolvedFilePath, resolvedBasesPath, approvedRoot);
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
    const result = await loader.persist(
      companyId,
      analysis.persistableRows,
      analysis.persistableBasePreps,
    );
    for (const warning of result?.preservedWarnings ?? []) {
      logger(`[menu-load:${jobId}] [${modeTag}] [preserved] ${warning}`);
    }
  }

  const report: MenuLoadReport = {
    jobId,
    filePath: safeFilePath,
    ...(safeBasesPath ? { basePrepsFilePath: safeBasesPath } : {}),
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
