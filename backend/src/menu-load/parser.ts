import fs from "node:fs";
import path from "node:path";
import type { ParsedMenuWorkbook, RawMenuRow } from "./types";

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (""),
 * embedded commas, and CRLF/LF newlines inside quoted values.
 */
function parseCsvRecords(content: string): Array<{ rowNumber: number; cells: string[] }> {
  const cleaned = content.replace(/^\uFEFF/, "");
  const records: Array<{ rowNumber: number; cells: string[] }> = [];

  let cells: string[] = [];
  let field = "";
  let inQuotes = false;
  let lineNumber = 1;
  let recordStartLine = 1;

  const pushRecord = () => {
    const hasAnyValue = cells.some((cell) => cell.length > 0) || field.length > 0;
    cells.push(field);
    field = "";
    if (hasAnyValue) {
      records.push({ rowNumber: recordStartLine, cells });
    }
    cells = [];
  };

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === "\n") lineNumber += 1;
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(field);
      field = "";
    } else if (ch === "\r" && next === "\n") {
      pushRecord();
      i += 1;
      lineNumber += 1;
      recordStartLine = lineNumber;
    } else if (ch === "\n" || ch === "\r") {
      pushRecord();
      lineNumber += 1;
      recordStartLine = lineNumber;
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error(`Malformed CSV: unclosed quote starting at line ${recordStartLine}.`);
  }

  if (cells.length > 0 || field.length > 0) {
    pushRecord();
  }

  return records;
}

export function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseCsvFile(content: string): RawMenuRow[] {
  const records = parseCsvRecords(content);
  if (records.length === 0) {
    return [];
  }

  const headers = records[0].cells.map((h) => h.trim());
  if (headers.every((h) => h.length === 0)) {
    throw new Error("CSV header row is empty.");
  }

  const rows: RawMenuRow[] = [];
  for (let i = 1; i < records.length; i += 1) {
    const rec = records[i];
    const data: Record<string, unknown> = {};
    for (let col = 0; col < headers.length; col += 1) {
      const key = headers[col];
      if (!key) continue;
      data[key] = rec.cells[col] ?? "";
    }
    rows.push({ rowNumber: rec.rowNumber, data });
  }

  return rows;
}

function toRawRows(items: unknown[]): RawMenuRow[] {
  return items.map((entry, idx) => ({
    rowNumber: idx + 1,
    data:
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {},
  }));
}

function pickArray(
  obj: Record<string, unknown>,
  keys: string[],
): unknown[] | null {
  for (const [k, v] of Object.entries(obj)) {
    if (keys.includes(normalizeHeaderKey(k)) && Array.isArray(v)) {
      return v;
    }
  }
  return null;
}

function parseJsonWorkbook(content: string): ParsedMenuWorkbook {
  const cleaned = content.replace(/^\uFEFF/, "");
  const parsed: unknown = JSON.parse(cleaned);

  if (Array.isArray(parsed)) {
    return { dishRows: toRawRows(parsed), basePrepRows: [] };
  }

  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const dishItems = pickArray(obj, ["all_brands", "allbrands", "dishes", "items"]);
    const baseItems = pickArray(obj, ["base_preps", "basepreps", "bases"]);
    if (dishItems || baseItems) {
      return {
        dishRows: dishItems ? toRawRows(dishItems) : [],
        basePrepRows: baseItems ? toRawRows(baseItems) : [],
      };
    }
  }

  throw new Error(
    "JSON menu file must be an array of dish objects or an object with 'allBrands'/'dishes'/'items' (and optional 'basePreps'/'bases') arrays.",
  );
}

export function resolveMenuFilePath(inputPath: string): string {
  if (typeof inputPath !== "string" || inputPath.trim().length === 0) {
    throw new Error("Menu filePath must be a non-empty string.");
  }
  return path.resolve(inputPath.trim());
}

function readCheckedFile(filePath: string): { ext: string; content: string } {
  const resolved = resolveMenuFilePath(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Menu file not found: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error(`Menu path is not a file: ${resolved}`);
  }
  return {
    ext: path.extname(resolved).toLowerCase(),
    content: fs.readFileSync(resolved, "utf-8"),
  };
}

export function parseMenuWorkbook(
  filePath: string,
  basePrepsFilePath?: string,
): ParsedMenuWorkbook {
  const { ext, content } = readCheckedFile(filePath);
  let workbook: ParsedMenuWorkbook;

  if (ext === ".csv") {
    workbook = { dishRows: parseCsvFile(content), basePrepRows: [] };
  } else if (ext === ".json") {
    workbook = parseJsonWorkbook(content);
  } else if (ext === ".xlsx" || ext === ".xls") {
    throw new Error(
      `Unsupported Excel file (${ext}). Export ALL_BRANDS (and optional BASE_PREPS) to .csv or .json before queuing the menu load.`,
    );
  } else {
    throw new Error(
      `Unsupported menu file extension '${ext || "(none)"}'. Use .csv or .json.`,
    );
  }

  if (basePrepsFilePath) {
    const baseFile = readCheckedFile(basePrepsFilePath);
    if (baseFile.ext === ".csv") {
      workbook.basePrepRows = parseCsvFile(baseFile.content);
    } else if (baseFile.ext === ".json") {
      const parsedBase = parseJsonWorkbook(baseFile.content);
      workbook.basePrepRows =
        parsedBase.basePrepRows.length > 0
          ? parsedBase.basePrepRows
          : parsedBase.dishRows;
    } else {
      throw new Error(
        `Unsupported base preps file extension '${baseFile.ext || "(none)"}'. Use .csv or .json.`,
      );
    }
  }

  return workbook;
}
