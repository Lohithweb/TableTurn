import fs from "node:fs";
import path from "node:path";
import type { RawMenuRow } from "./types";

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

  const headerRecord = records[0];
  const headers = headerRecord.cells.map((h) => h.trim());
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

function parseJsonFile(content: string): RawMenuRow[] {
  const cleaned = content.replace(/^\uFEFF/, "");
  const parsed: unknown = JSON.parse(cleaned);
  const items = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).items)
      ? ((parsed as Record<string, unknown>).items as unknown[])
      : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).dishes)
        ? ((parsed as Record<string, unknown>).dishes as unknown[])
        : null;

  if (!items) {
    throw new Error(
      "JSON menu file must be an array of dish objects (or an object with an 'items' or 'dishes' array).",
    );
  }

  return items.map((entry, idx) => ({
    rowNumber: idx + 1,
    data:
      entry && typeof entry === "object" && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {},
  }));
}

export function resolveMenuFilePath(inputPath: string): string {
  if (typeof inputPath !== "string" || inputPath.trim().length === 0) {
    throw new Error("Menu filePath must be a non-empty string.");
  }
  return path.resolve(inputPath.trim());
}

export function parseMenuFile(filePath: string): RawMenuRow[] {
  const resolved = resolveMenuFilePath(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Menu file not found: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error(`Menu path is not a file: ${resolved}`);
  }

  const ext = path.extname(resolved).toLowerCase();
  const content = fs.readFileSync(resolved, "utf-8");

  if (ext === ".csv") {
    return parseCsvFile(content);
  }
  if (ext === ".json") {
    return parseJsonFile(content);
  }
  if (ext === ".xlsx" || ext === ".xls") {
    throw new Error(
      `Unsupported Excel file (${ext}). Export the sheet to .csv or .json before queuing the menu load.`,
    );
  }
  throw new Error(
    `Unsupported menu file extension '${ext || "(none)"}'. Use .csv or .json.`,
  );
}
