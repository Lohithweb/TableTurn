import { createHash } from "node:crypto";
import { DEFAULT_KITCHENS } from "./config";
import { normalizeHeaderKey } from "./parser";
import type {
  BasePrepRowReport,
  CanonicalStation,
  KitchenAvailabilityInput,
  KitchenId,
  MenuAnalysisResult,
  MenuLoadReportCounts,
  MenuLoadRowReport,
  NormalizedBasePrepRow,
  NormalizedMenuRow,
  ParsedMenuWorkbook,
  RawMenuRow,
  VegMark,
} from "./types";

const MAX_INT32 = 2147483647;

const STATION_ALIASES = new Map<string, CanonicalStation>([
  ["curry", "CURRY"],
  ["curry station", "CURRY"],
  ["gravy", "CURRY"],
  ["gravy station", "CURRY"],
  ["wok", "WOK"],
  ["wok station", "WOK"],
  ["chinese", "WOK"],
  ["grill", "GRILL"],
  ["grill station", "GRILL"],
  ["tandoor", "GRILL"],
  ["fry", "FRY"],
  ["fryer", "FRY"],
  ["fry station", "FRY"],
  ["tawa", "TAWA"],
  ["tawa station", "TAWA"],
  ["biryani", "BIRYANI"],
  ["biryani station", "BIRYANI"],
  ["cold", "COLD"],
  ["cold station", "COLD"],
  ["cold/assembly", "COLD"],
  ["cold assembly", "COLD"],
  ["assembly", "COLD"],
]);

const NON_VEG_PATTERN =
  /\b(chicken|egg|mutton|fish|prawn|shrimp|meat|beef|pork|lamb|keema|bacon|ham|sausage|crab)\b/i;

const LIKELY_VEG_DISH_PATTERN =
  /\b(veg|paneer|dal|rajma|chole|curd|gulab jamun|gajar halwa|cold coffee|masala chaas|loaded fries|peri peri fries|mushroom|falafel|aloo)\b/i;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function codeify(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function hashShort(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 8);
}

function collapseSpaces(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function buildLookup(
  data: Record<string, unknown>,
): Map<string, { key: string; value: unknown }> {
  const map = new Map<string, { key: string; value: unknown }>();
  for (const [key, value] of Object.entries(data)) {
    const normalized = normalizeHeaderKey(key);
    if (!map.has(normalized)) {
      map.set(normalized, { key, value });
    }
  }
  return map;
}

function pickField(
  lookup: Map<string, { key: string; value: unknown }>,
  aliases: string[],
): { key: string; value: unknown } | null {
  for (const alias of aliases) {
    const hit = lookup.get(alias);
    if (hit) return hit;
  }
  return null;
}

function readCleanString(
  field: { key: string; value: unknown } | null,
  label: string,
  corrections: string[],
): string | null {
  if (!field || field.value === null || field.value === undefined) return null;
  const raw = String(field.value);
  if (raw.trim().length === 0) return null;
  const cleaned = collapseSpaces(raw);
  if (cleaned !== raw) {
    corrections.push(`Trimmed/normalized whitespace in ${label}.`);
  }
  return cleaned;
}

function normalizeBrandCasing(brand: string, corrections: string[]): string {
  if (brand.length > 2 && brand === brand.toUpperCase() && /[A-Z]/.test(brand)) {
    const titled = brand
      .toLowerCase()
      .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    corrections.push(`Normalized brand casing '${brand}' -> '${titled}'.`);
    return titled;
  }
  return brand;
}

function normalizeStation(
  field: { key: string; value: unknown } | null,
  corrections: string[],
): { ok: boolean; value: CanonicalStation | null; error?: string } {
  const cleaned = readCleanString(field, "station", corrections);
  if (!cleaned) return { ok: true, value: null };
  const mapped = STATION_ALIASES.get(cleaned.toLowerCase());
  if (!mapped) {
    return { ok: false, value: null, error: `Unknown station '${cleaned}'.` };
  }
  if (cleaned !== mapped) {
    corrections.push(`Normalized station '${cleaned}' -> '${mapped}'.`);
  }
  return { ok: true, value: mapped };
}

function parsePrepTimeMins(
  field: { key: string; value: unknown } | null,
  corrections: string[],
): { ok: boolean; mins: number | null; formatted: string | null; error?: string } {
  if (!field || field.value === null || field.value === undefined) {
    return { ok: true, mins: null, formatted: null };
  }
  const raw = String(field.value).trim();
  if (!raw) return { ok: true, mins: null, formatted: null };

  // HH:MM format observed in Excel (e.g. "0:12" = 12 minutes)
  const colonMatch = raw.match(/^(\d+):(\d{1,2})$/);
  if (colonMatch) {
    const mins = Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
    if (mins > 0) {
      corrections.push(`Normalized prep time '${raw}' -> ${mins} mins.`);
      return { ok: true, mins, formatted: `${mins} mins` };
    }
  }

  // Range format (e.g. "10-12" -> upper bound 12 mins for safe promised ready time)
  const rangeMatch = raw.match(/^(\d+)\s*-\s*(\d+)\s*(?:m|min|mins|minutes)?$/i);
  if (rangeMatch) {
    const mins = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
    if (mins > 0) {
      corrections.push(`Normalized prep time range '${raw}' -> ${mins} mins.`);
      return { ok: true, mins, formatted: `${mins} mins` };
    }
  }

  // Plain integer or unit-suffixed format (e.g. "12", "12m", "12 min", "15 mins")
  const simpleMatch = raw.match(/^(\d+)\s*(m|min|mins|minutes)?$/i);
  if (simpleMatch) {
    const mins = Number(simpleMatch[1]);
    if (mins > 0) {
      const formatted = `${mins} mins`;
      if (raw !== formatted && simpleMatch[2]) {
        corrections.push(`Normalized prep time '${raw}' -> ${formatted}.`);
      } else if (!simpleMatch[2]) {
        corrections.push(`Formatted prep time '${raw}' -> ${formatted}.`);
      }
      return { ok: true, mins, formatted };
    }
  }

  return { ok: false, mins: null, formatted: null, error: `Invalid prep time '${raw}'.` };
}

function parseVegMark(
  field: { key: string; value: unknown } | null,
  corrections: string[],
): { ok: boolean; value: VegMark | null; error?: string } {
  const cleaned = readCleanString(field, "veg/non-veg mark", corrections);
  if (!cleaned) return { ok: true, value: null };
  const lowered = cleaned.toLowerCase();

  if (["veg", "v", "vegetarian"].includes(lowered)) {
    if (cleaned !== "VEG") {
      corrections.push(`Normalized veg mark '${cleaned}' -> 'VEG'.`);
    }
    return { ok: true, value: "VEG" };
  }
  if (["nv", "non-veg", "non veg", "nonveg", "non-vegetarian", "non vegetarian"].includes(lowered)) {
    if (cleaned !== "NON_VEG") {
      corrections.push(`Normalized veg mark '${cleaned}' -> 'NON_VEG'.`);
    }
    return { ok: true, value: "NON_VEG" };
  }

  return { ok: false, value: null, error: `Invalid veg/non-veg mark '${cleaned}'.` };
}

interface ParsedPriceResult {
  ok: boolean;
  value: number | null;
  error?: string;
}

function parsePricePaise(
  field: { key: string; value: unknown } | null,
  label: string,
  required: boolean,
  corrections: string[],
): ParsedPriceResult {
  if (!field || field.value === null || field.value === undefined) {
    if (required) return { ok: false, value: null, error: `Missing required ${label}.` };
    return { ok: true, value: null };
  }

  const normalizedKey = normalizeHeaderKey(field.key);
  const rawStr = String(field.value).trim();

  if (rawStr.length === 0) {
    if (required) return { ok: false, value: null, error: `Missing required ${label}.` };
    corrections.push(`Normalized blank ${label} to pending (null).`);
    return { ok: true, value: null };
  }

  if (!required && /^(n\/?a|na|pending|tbd|null|-|none)$/i.test(rawStr)) {
    corrections.push(`Normalized ${label} '${rawStr}' to pending (null).`);
    return { ok: true, value: null };
  }

  const isExplicitPaise = normalizedKey.includes("paise");
  const isExplicitRupees =
    normalizedKey.includes("inr") ||
    normalizedKey.includes("rupee") ||
    normalizedKey === "price" ||
    normalizedKey === "price_own_site" ||
    normalizedKey === "own_site_price" ||
    normalizedKey === "website_price" ||
    normalizedKey === "price_apps" ||
    normalizedKey === "app_price_inr" ||
    normalizedKey === "apps_price";

  const hasCurrencyDecoration = /₹|rs\.?|inr|\/-|,/i.test(rawStr);
  const stripped = rawStr
    .replace(/₹/g, "")
    .replace(/\b(rs\.?|inr)\b/gi, "")
    .replace(/\/-$/g, "")
    .replace(/,/g, "")
    .trim();

  if (!/^-?\d+(\.\d+)?$/.test(stripped)) {
    return { ok: false, value: null, error: `Invalid ${label}: '${rawStr}'.` };
  }

  const numeric = Number(stripped);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return { ok: false, value: null, error: `${label} cannot be negative: '${rawStr}'.` };
  }

  const isDecimal = stripped.includes(".");
  let paise: number;

  if (isExplicitPaise) {
    if (!Number.isInteger(numeric)) {
      return { ok: false, value: null, error: `${label} in paise must be a whole integer: '${rawStr}'.` };
    }
    paise = numeric;
    if (hasCurrencyDecoration || String(field.value) !== stripped) {
      corrections.push(`Cleaned formatting in ${label} '${rawStr}' -> ${paise} paise.`);
    }
  } else if (isExplicitRupees || isDecimal || hasCurrencyDecoration) {
    paise = Math.round(numeric * 100);
    corrections.push(`Converted ${label} '${rawStr}' to ${paise} paise.`);
  } else {
    if (!Number.isInteger(numeric)) {
      return { ok: false, value: null, error: `Invalid integer ${label}: '${rawStr}'.` };
    }
    paise = numeric;
    if (String(field.value) !== rawStr) {
      corrections.push(`Trimmed whitespace in ${label}.`);
    }
  }

  if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_INT32) {
    return { ok: false, value: null, error: `${label} out of allowed integer range: ${paise}.` };
  }

  return { ok: true, value: paise };
}

function parseBoolAvailability(
  raw: string,
): boolean | null {
  const lowered = raw.toLowerCase();
  if (["true", "1", "yes", "y", "available", "in stock", "in_stock", "live"].includes(lowered)) {
    return true;
  }
  if (["false", "0", "no", "n", "unavailable", "out of stock", "out_of_stock"].includes(lowered)) {
    return false;
  }
  return null;
}

function parseAvailabilityFlag(
  field: { key: string; value: unknown } | null,
  reasonField: { key: string; value: unknown } | null,
  kitchenId: KitchenId,
  corrections: string[],
  defaultUnavailableReason: string,
): KitchenAvailabilityInput {
  let available = true;
  let unavailableReason: string | null = null;

  if (field && field.value !== null && field.value !== undefined) {
    const raw = String(field.value).trim();
    if (raw.length > 0) {
      const parsed = parseBoolAvailability(raw);
      if (parsed === null) {
        available = false;
        unavailableReason = `Unrecognized availability flag '${raw}'`;
        corrections.push(
          `Set ${kitchenId} availability to unavailable for unrecognized value '${raw}'.`,
        );
      } else {
        available = parsed;
      }
    }
  }

  if (!available) {
    const explicitReason = readCleanString(
      reasonField,
      `${kitchenId} unavailable reason`,
      corrections,
    );
    unavailableReason = explicitReason ?? unavailableReason ?? defaultUnavailableReason;
  }

  return { kitchenId, available, unavailableReason };
}

function buildBaseNotes(parts: {
  station: CanonicalStation | null;
  batchSize: string | null;
  holdingTime: string | null;
  owner: string | null;
}): string | null {
  const entries: string[] = [];
  if (parts.station) entries.push(`station=${parts.station}`);
  if (parts.batchSize) entries.push(`batch=${parts.batchSize}`);
  if (parts.holdingTime) entries.push(`holding=${parts.holdingTime}`);
  if (parts.owner) entries.push(`owner=${parts.owner}`);
  return entries.length > 0 ? entries.join("; ") : null;
}

function deterministicDishId(
  companyId: string,
  brandId: string,
  dishName: string,
): string {
  const canonical = `${companyId}|${brandId}|${dishName.toLowerCase()}`;
  const slug = slugify(dishName).slice(0, 24) || "dish";
  return `menu-${slug}-${hashShort(canonical)}`;
}

function deterministicBrandId(brandName: string): string {
  return `brand-${slugify(brandName)}`;
}

function buildCounts(rows: Array<{ status: "loaded" | "corrected" | "left_out" }>): MenuLoadReportCounts {
  return {
    total: rows.length,
    loaded: rows.filter((r) => r.status === "loaded").length,
    corrected: rows.filter((r) => r.status === "corrected").length,
    leftOut: rows.filter((r) => r.status === "left_out").length,
  };
}

function leftOutDishRow(
  item: {
    rowNumber: number;
    sku: string | null;
    brandName: string | null;
    name: string | null;
    priceResult: ParsedPriceResult;
    appPriceResult: ParsedPriceResult;
    stationRes: { value: CanonicalStation | null };
    prepTimeRes: { mins: number | null };
    packaging: string | null;
    vegRes: { value: VegMark | null };
    live: boolean;
  },
  reason: string,
): MenuLoadRowReport {
  return {
    sheet: "ALL_BRANDS",
    rowNumber: item.rowNumber,
    sku: item.sku,
    brand: item.brandName,
    name: item.name,
    status: "left_out",
    reason,
    dishId: null,
    pricePaise: item.priceResult.value,
    appPricePaise: item.appPriceResult.value,
    station: item.stationRes.value,
    prepTimeMins: item.prepTimeRes.mins,
    packaging: item.packaging,
    vegMark: item.vegRes.value,
    live: item.live,
  };
}

function analyzeBasePrepRows(rawBaseRows: RawMenuRow[]): {
  reports: BasePrepRowReport[];
  persistable: NormalizedBasePrepRow[];
  byName: Map<string, NormalizedBasePrepRow>;
} {
  const reports: BasePrepRowReport[] = [];
  const persistable: NormalizedBasePrepRow[] = [];
  const byName = new Map<string, NormalizedBasePrepRow>();
  const seen = new Map<string, number>();

  for (const row of rawBaseRows) {
    const corrections: string[] = [];
    const lookup = buildLookup(row.data);

    const name = readCleanString(
      pickField(lookup, ["base", "base_name", "name", "base_prep"]),
      "base name",
      corrections,
    );
    const stationRes = normalizeStation(
      pickField(lookup, ["station", "kitchen_station"]),
      corrections,
    );
    const batchSize = readCleanString(
      pickField(lookup, ["batch_size", "batchsize", "batch"]),
      "batch size",
      corrections,
    );
    const holdingTime = readCleanString(
      pickField(lookup, ["holding_time", "holdingtime", "holding"]),
      "holding time",
      corrections,
    );
    const owner = readCleanString(
      pickField(lookup, ["owner"]),
      "owner",
      corrections,
    );

    const errors: string[] = [];
    if (!name) errors.push("Missing base name.");
    if (!stationRes.ok) errors.push(stationRes.error || "Invalid station.");

    if (errors.length > 0 || !name) {
      reports.push({
        sheet: "BASE_PREPS",
        rowNumber: row.rowNumber,
        name,
        station: stationRes.value,
        status: "left_out",
        reason: errors.join(" "),
        baseId: null,
      });
      continue;
    }

    const key = name.toLowerCase();
    const existingRow = seen.get(key);
    if (existingRow !== undefined) {
      reports.push({
        sheet: "BASE_PREPS",
        rowNumber: row.rowNumber,
        name,
        station: stationRes.value,
        status: "left_out",
        reason: `Duplicate base preparation (already seen at row ${existingRow}).`,
        baseId: null,
      });
      continue;
    }
    seen.set(key, row.rowNumber);

    const slug = slugify(name);
    const normalized: NormalizedBasePrepRow = {
      id: `base-${slug}`,
      code: codeify(name),
      name,
      unit: batchSize || "unit",
      station: stationRes.value,
      batchSize,
      holdingTime,
      owner,
      notes: buildBaseNotes({
        station: stationRes.value,
        batchSize,
        holdingTime,
        owner,
      }),
    };

    const status = corrections.length > 0 ? "corrected" : "loaded";
    reports.push({
      sheet: "BASE_PREPS",
      rowNumber: row.rowNumber,
      name,
      station: stationRes.value,
      status,
      reason: status === "corrected" ? corrections.join(" ") : "Valid base preparation loaded cleanly.",
      baseId: normalized.id,
    });

    persistable.push(normalized);
    byName.set(key, normalized);
  }

  return { reports, persistable, byName };
}

function resolveDishBasePreps(
  field: { key: string; value: unknown } | null,
  baseLookup: Map<string, NormalizedBasePrepRow>,
  corrections: string[],
): NormalizedBasePrepRow[] {
  if (!field || field.value === null || field.value === undefined) return [];

  const rawList: string[] = Array.isArray(field.value)
    ? field.value.map((v) => String(v))
    : String(field.value).split(/[;|,]/);

  const seen = new Set<string>();
  const result: NormalizedBasePrepRow[] = [];

  for (const item of rawList) {
    const cleaned = collapseSpaces(item);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    const matched = baseLookup.get(key);
    const slug = slugify(matched ? matched.name : cleaned);
    if (!slug) continue;
    if (seen.has(slug)) {
      corrections.push(`Removed duplicate base preparation '${cleaned}'.`);
      continue;
    }
    seen.add(slug);

    if (matched) {
      if (cleaned !== matched.name) {
        corrections.push(`Matched base prep '${cleaned}' -> '${matched.name}'.`);
      }
      result.push(matched);
    } else {
      result.push({
        id: `base-${slug}`,
        code: codeify(cleaned),
        name: cleaned,
        unit: "unit",
        station: null,
        batchSize: null,
        holdingTime: null,
        owner: null,
        notes: null,
      });
    }
  }

  result.sort((a, b) => a.id.localeCompare(b.id));
  return result;
}

export function analyzeMenuWorkbook(
  workbook: ParsedMenuWorkbook,
  companyId: string,
): MenuAnalysisResult {
  const baseAnalysis = analyzeBasePrepRows(workbook.basePrepRows);
  const preParsed = workbook.dishRows.map((row) => {
    const corrections: string[] = [];
    const lookup = buildLookup(row.data);

    const sku = readCleanString(
      pickField(lookup, ["sku", "item_code", "dish_sku", "code"]),
      "SKU",
      corrections,
    );
    const rawBrand = readCleanString(
      pickField(lookup, ["brand", "brand_name", "brandname"]),
      "brand",
      corrections,
    );
    const brandName = rawBrand ? normalizeBrandCasing(rawBrand, corrections) : null;
    const name = readCleanString(
      pickField(lookup, ["dish", "name", "dish_name", "item_name", "title"]),
      "dish name",
      corrections,
    );
    const description = readCleanString(
      pickField(lookup, ["description", "desc", "notes"]),
      "description",
      corrections,
    );
    const packaging = readCleanString(
      pickField(lookup, ["packaging", "pack_code", "packaging_code"]),
      "packaging",
      corrections,
    );
    const prepTimeRes = parsePrepTimeMins(
      pickField(lookup, ["prep_time", "preptime", "preparation_time", "prep"]),
      corrections,
    );
    const stationRes = normalizeStation(
      pickField(lookup, ["station", "kitchen_station"]),
      corrections,
    );
    const vegRes = parseVegMark(
      pickField(lookup, ["veg_nv", "vegnv", "veg_mark", "diet", "is_veg"]),
      corrections,
    );

    const priceField = pickField(lookup, [
      "price_paise",
      "pricepaise",
      "unit_price_paise",
      "unit_price",
      "unitprice",
      "price_own_site",
      "own_site_price",
      "website_price",
      "price_inr",
      "price",
    ]);
    const priceResult = parsePricePaise(priceField, "unit price", true, corrections);

    const appPriceField = pickField(lookup, [
      "app_price_paise",
      "apppricepaise",
      "app_price",
      "appprice",
      "price_apps",
      "apps_price",
      "app_price_inr",
    ]);
    const appPriceResult = parsePricePaise(appPriceField, "app price", false, corrections);

    const basePreps = resolveDishBasePreps(
      pickField(lookup, ["base_prep", "bases", "base_preps", "base_preparations", "shared_bases"]),
      baseAnalysis.byName,
      corrections,
    );

    const liveField = pickField(lookup, ["live", "is_live"]);
    const defaultAvailField = pickField(lookup, ["available", "is_available"]);
    const defaultReason =
      liveField && parseBoolAvailability(String(liveField.value ?? "").trim()) === false
        ? "Not live (LIVE=N) in client menu file"
        : "Marked unavailable by menu load";

    const availability = DEFAULT_KITCHENS.map((kitchenId) => {
      const kLower = kitchenId.toLowerCase();
      const specificField = pickField(lookup, [
        `${kLower}_available`,
        `available_${kLower}`,
        `${kLower}_is_available`,
      ]);
      const specificReason = pickField(lookup, [
        `${kLower}_unavailable_reason`,
        `${kLower}_reason`,
        "unavailable_reason",
      ]);
      return parseAvailabilityFlag(
        specificField ?? defaultAvailField ?? liveField,
        specificReason,
        kitchenId,
        corrections,
        defaultReason,
      );
    });

    const live = availability.some((a) => a.available);

    return {
      rowNumber: row.rowNumber,
      sku,
      brandName,
      name,
      description,
      packaging,
      prepTimeRes,
      stationRes,
      vegRes,
      priceResult,
      appPriceResult,
      basePreps,
      availability,
      live,
      corrections,
    };
  });

  // Pass 1: Detect duplicate SKUs shared across distinct (brand, name) pairs.
  // Per CR-001 / DECISION_LOG.md, duplicate SKUs are preserved without inventing mappings.
  const skuToDishes = new Map<string, Set<string>>();
  for (const item of preParsed) {
    if (!item.sku || !item.brandName || !item.name) continue;
    const dishKey = `${item.brandName.toLowerCase()}|${item.name.toLowerCase()}`;
    const key = item.sku.toUpperCase();
    if (!skuToDishes.has(key)) skuToDishes.set(key, new Set());
    skuToDishes.get(key)!.add(dishKey);
  }

  // Pass 2: Build deterministic row-by-row report and persistable normalized rows.
  const seenDishes = new Map<string, number>();
  const rows: MenuLoadRowReport[] = [];
  const persistableRows: NormalizedMenuRow[] = [];

  for (const item of preParsed) {
    const errors: string[] = [];
    if (!item.brandName) errors.push("Missing brand name.");
    if (!item.name) errors.push("Missing dish name.");
    if (!item.priceResult.ok) errors.push(item.priceResult.error || "Invalid unit price.");
    if (!item.appPriceResult.ok) errors.push(item.appPriceResult.error || "Invalid app price.");
    if (!item.stationRes.ok) errors.push(item.stationRes.error || "Invalid station.");
    if (!item.prepTimeRes.ok) errors.push(item.prepTimeRes.error || "Invalid prep time.");
    if (!item.vegRes.ok) errors.push(item.vegRes.error || "Invalid veg/non-veg mark.");

    // BRD R6 / Rule 11.3 / Acceptance #3: a dish with any non-veg base cannot be saved as VEG.
    if (item.vegRes.value === "VEG") {
      const nonVegBase = item.basePreps.find((b) => NON_VEG_PATTERN.test(b.name));
      if (nonVegBase) {
        errors.push(
          `R6 violation: dish marked VEG cannot use non-veg base '${nonVegBase.name}'.`,
        );
      }
    }

    if (errors.length > 0 || !item.brandName || !item.name || item.priceResult.value === null) {
      rows.push(leftOutDishRow(item, errors.join(" ")));
      continue;
    }

    const dishKey = `${item.brandName.toLowerCase()}|${item.name.toLowerCase()}`;
    const existingRowNumber = seenDishes.get(dishKey);
    if (existingRowNumber !== undefined) {
      rows.push(
        leftOutDishRow(
          item,
          `Duplicate dish entry in file (already seen at row ${existingRowNumber}).`,
        ),
      );
      continue;
    }
    seenDishes.set(dishKey, item.rowNumber);

    const warnings: string[] = [];

    // Preserve duplicate SKUs without inventing remappings (CR-001).
    if (item.sku && (skuToDishes.get(item.sku.toUpperCase())?.size ?? 0) > 1) {
      warnings.push(
        `Duplicate SKU '${item.sku}' preserved without remapping (pending CR-001).`,
      );
    }

    // R5: A base preparation belongs to one station; adopt base's canonical station if mismatched.
    let resolvedStation = item.stationRes.value;
    const baseWithStation = item.basePreps.find((b) => b.station !== null);
    if (baseWithStation && baseWithStation.station) {
      if (resolvedStation && resolvedStation !== baseWithStation.station) {
        warnings.push(
          `Station mismatch: dish listed '${resolvedStation}' but base '${baseWithStation.name}' belongs to '${baseWithStation.station}' (R5).`,
        );
      }
      resolvedStation = baseWithStation.station;
    }

    // BRD Section 8 & Open Points review warnings (never silently altering client data).
    if (item.basePreps.some((b) => b.name.toLowerCase() === "thali assembly")) {
      warnings.push(
        "Base 'Thali assembly' pending client clarification on actual thali bases (BRD Open Point #1).",
      );
    }
    if (
      item.appPriceResult.value !== null &&
      item.appPriceResult.value === item.priceResult.value
    ) {
      warnings.push(
        "App price equals own-site price (expected commission markup; BRD Section 8).",
      );
    }
    if (!item.packaging) {
      warnings.push("Packaging code missing in store list (BRD Section 8).");
    }
    if (
      item.vegRes.value === "NON_VEG" &&
      LIKELY_VEG_DISH_PATTERN.test(item.name) &&
      !NON_VEG_PATTERN.test(item.name) &&
      !item.basePreps.some((b) => NON_VEG_PATTERN.test(b.name))
    ) {
      warnings.push(
        "Review veg mark: marked NON_VEG but dish/bases look vegetarian (BRD Section 8).",
      );
    }

    const brandId = deterministicBrandId(item.brandName);
    const brandCode = codeify(item.brandName);
    const dishId = deterministicDishId(companyId, brandId, item.name);
    const status = item.corrections.length > 0 ? "corrected" : "loaded";

    const reasonParts: string[] =
      status === "corrected" ? [...item.corrections] : ["Valid row loaded cleanly."];
    if (warnings.length > 0) {
      reasonParts.push(...warnings);
    }
    const reason = reasonParts.join(" ");

    rows.push({
      sheet: "ALL_BRANDS",
      rowNumber: item.rowNumber,
      sku: item.sku,
      brand: item.brandName,
      name: item.name,
      status,
      reason,
      dishId,
      pricePaise: item.priceResult.value,
      appPricePaise: item.appPriceResult.value,
      station: resolvedStation,
      prepTimeMins: item.prepTimeRes.mins,
      packaging: item.packaging,
      vegMark: item.vegRes.value,
      live: item.live,
    });

    persistableRows.push({
      dishId,
      brandId,
      brandName: item.brandName,
      brandCode,
      sku: item.sku,
      name: item.name,
      description: item.description,
      pricePaise: item.priceResult.value,
      appPricePaise: item.appPriceResult.value,
      prepTime: item.prepTimeRes.formatted,
      basePreps: item.basePreps,
      availability: item.availability,
    });
  }

  return {
    counts: buildCounts(rows),
    basePrepCounts: buildCounts(baseAnalysis.reports),
    rows,
    basePreps: baseAnalysis.reports,
    persistableBasePreps: baseAnalysis.persistable,
    persistableRows,
  };
}
