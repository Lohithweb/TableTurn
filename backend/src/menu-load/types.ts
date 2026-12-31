export type RowStatus = "loaded" | "corrected" | "left_out";

export type KitchenId = "HSR" | "WHITEFIELD";

export interface RawMenuRow {
  rowNumber: number;
  data: Record<string, unknown>;
}

export interface KitchenAvailabilityInput {
  kitchenId: KitchenId;
  available: boolean;
  unavailableReason: string | null;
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
  basePreps: Array<{
    id: string;
    code: string;
    name: string;
    unit: string;
  }>;
  availability: KitchenAvailabilityInput[];
}

export interface MenuLoadRowReport {
  rowNumber: number;
  sku: string | null;
  brand: string | null;
  name: string | null;
  status: RowStatus;
  reason: string;
  dishId: string | null;
  pricePaise: number | null;
  appPricePaise: number | null;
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
  companyId: string;
  dryRun: boolean;
  generatedAt: string;
  counts: MenuLoadReportCounts;
  rows: MenuLoadRowReport[];
}

export interface MenuLoadJobData {
  filePath: string;
  companyId?: string;
  dryRun?: boolean;
}

export interface MenuLoadJobStatusResponse {
  jobId: string;
  queue: string;
  status: string;
  dryRun: boolean;
  filePath: string;
  createdAt: string | null;
  finishedAt: string | null;
  failedReason?: string;
  report?: MenuLoadReport;
}

export interface MenuAnalysisResult {
  counts: MenuLoadReportCounts;
  rows: MenuLoadRowReport[];
  persistableRows: NormalizedMenuRow[];
}
