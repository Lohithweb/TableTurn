export type RowStatus = "loaded" | "corrected" | "left_out";

export type KitchenId = "HSR" | "WHITEFIELD";

export type CanonicalStation =
  | "CURRY"
  | "WOK"
  | "GRILL"
  | "FRY"
  | "TAWA"
  | "BIRYANI"
  | "COLD";

export type VegMark = "VEG" | "NON_VEG";

export interface RawMenuRow {
  rowNumber: number;
  data: Record<string, unknown>;
}

export interface ParsedMenuWorkbook {
  dishRows: RawMenuRow[];
  basePrepRows: RawMenuRow[];
}

export interface KitchenAvailabilityInput {
  kitchenId: KitchenId;
  available: boolean;
  unavailableReason: string | null;
}

export interface NormalizedBasePrepRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  station: CanonicalStation | null;
  batchSize: string | null;
  holdingTime: string | null;
  owner: string | null;
  notes: string | null;
}

export interface BasePrepRowReport {
  sheet: "BASE_PREPS";
  rowNumber: number;
  name: string | null;
  station: CanonicalStation | null;
  status: RowStatus;
  reason: string;
  baseId: string | null;
}

export interface NormalizedMenuRow {
  dishId: string;
  brandId: string;
  brandName: string;
  brandCode: string;
  sku: string | null;
  name: string;
  description: string | null;
  pricePaise: number;
  appPricePaise: number | null;
  prepTime: string | null;
  basePreps: NormalizedBasePrepRow[];
  availability: KitchenAvailabilityInput[];
}

export interface MenuLoadRowReport {
  sheet: "ALL_BRANDS";
  rowNumber: number;
  sku: string | null;
  brand: string | null;
  name: string | null;
  status: RowStatus;
  reason: string;
  dishId: string | null;
  pricePaise: number | null;
  appPricePaise: number | null;
  station: CanonicalStation | null;
  prepTimeMins: number | null;
  packaging: string | null;
  vegMark: VegMark | null;
  live: boolean;
}

export interface MenuLoadReportCounts {
  total: number;
  loaded: number;
  corrected: number;
  leftOut: number;
}

export interface MenuLoadReport {
  jobId: string;
  filePath: string;
  basePrepsFilePath?: string;
  companyId: string;
  dryRun: boolean;
  generatedAt: string;
  counts: MenuLoadReportCounts;
  basePrepCounts: MenuLoadReportCounts;
  rows: MenuLoadRowReport[];
  basePreps: BasePrepRowReport[];
}

export interface MenuLoadJobData {
  filePath: string;
  basePrepsFilePath?: string;
  companyId?: string;
  dryRun?: boolean;
  approvedRoot?: string;
}

export interface MenuLoadJobStatusResponse {
  jobId: string;
  queue: string;
  status: string;
  companyId: string;
  dryRun: boolean;
  filePath: string;
  basePrepsFilePath?: string;
  createdAt: string | null;
  finishedAt: string | null;
  failedReason?: string;
  report?: MenuLoadReport;
}

export interface MenuAnalysisResult {
  counts: MenuLoadReportCounts;
  basePrepCounts: MenuLoadReportCounts;
  rows: MenuLoadRowReport[];
  basePreps: BasePrepRowReport[];
  persistableBasePreps: NormalizedBasePrepRow[];
  persistableRows: NormalizedMenuRow[];
}
