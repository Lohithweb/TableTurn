import { createHash } from "node:crypto";
import { DEFAULT_KITCHENS } from "./config";
import { normalizeHeaderKey } from "./parser";
import type {
  KitchenAvailabilityInput,
  KitchenId,
  MenuAnalysisResult,
  MenuLoadRowReport,
  NormalizedMenuRow,
  RawMenuRow,
} from "./types";

const MAX_INT32 = 2147483647;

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

function buildLookup(data: Record<string, unknown>): Map<string, { key: string; value: unknown }> {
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
  // Only convert all-uppercase single/multi-word labels (e.g. "BOWLFUL" -> "Bowlful")
  // so intentional mixed case like "WrapStreet" stays untouched.
  if (brand.length > 2 && brand === brand.toUpperCase() && /[A-Z]/.test(brand)) {
    const titled = brand
      .toLowerCase()
      .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
    corrections.push(`Normalized brand casing '${brand}' -> '${titled}'.`);
    return titled;
  }
  return brand;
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
    return required
      ? { ok: false, value: null, error: `Missing required ${label}.` }
      : { ok: true, value: null };
  }

  const normalizedKey = normalizeHeaderKey(field.key);
  const rawStr = String(field.value).trim();

  if (rawStr.length === 0) {
    return required
      ? { ok: false, value: null, error: `Missing required ${label}.` }
      : { ok: true, value: null };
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
    normalizedKey === "own_site_price" ||
    normalizedKey === "website_price" ||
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

function parseAvailabilityFlag(
  field: { key: string; value: unknown } | null,
  reasonField: { key: string; value: unknown } | null,
  kitchenId: KitchenId,
  corrections: string[],
): KitchenAvailabilityInput {
  let available = true;
  let unavailableReason: string | null = null;

  if (field && field.value !== null && field.value !== undefined) {
    const raw = String(field.value).trim();
    if (raw.length > 0) {
      const lowered = raw.toLowerCase();
      if (["true", "1", "yes", "y", "available", "in stock", "in_stock"].includes(lowered)) {
        available = true;
      } else if (
        ["false", "0", "no", "n", "unavailable", "out of stock", "out_of_stock"].includes(lowered)
      ) {
        available = false;
      } else {
        available = false;
        unavailableReason = `Unrecognized availability flag '${raw}'`;
        corrections.push(
          `Set ${kitchenId} availability to unavailable for unrecognized value '${raw}'.`,
        );
      }
    }
  }

  if (!available) {
    const explicitReason = readCleanString(
      reasonField,
      `${kitchenId} unavailable reason`,
      corrections,
    );
    unavailableReason =
      explicitReason ?? unavailableReason ?? `Marked unavailable in ${kitchenId} by menu load`;
  }

  return {
    kitchenId,
    available,
    unavailableReason,
  };
}

function parseBasePreps(
  field: { key: string; value: unknown } | null,
  corrections: string[],
): Array<{ id: string; code: string; name: string; unit: string }> {
  if (!field || field.value === null || field.value === undefined) return [];

  const rawList: string[] = Array.isArray(field.value)
    ? field.value.map((v) => String(v))
    : String(field.value).split(/[;|,]/);

  const seen = new Set<string>();
  const result: Array<{ id: string; code: string; name: string; unit: string }> = [];

  for (const item of rawList) {
    const cleaned = collapseSpaces(item);
    if (!cleaned) continue;
    const slug = slugify(cleaned);
    if (!slug) continue;
    if (seen.has(slug)) {
      corrections.push(`Removed duplicate base preparation '${cleaned}'.`);
      continue;
    }
    seen.add(slug);
    result.push({
      id: `base-${slug}`,
      code: codeify(cleaned),
      name: cleaned,
      unit: "unit",
    });
  }

  result.sort((a, b) => a.id.localeCompare(b.id));
  return result;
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

function leftOutRow(
  item: {
    rowNumber: number;
    sku: string | null;
    brandName: string | null;
    name: string | null;
    priceResult: ParsedPriceResult;
    appPriceResult: ParsedPriceResult;
  },
  reason: string,
): MenuLoadRowReport {
  return {
    rowNumber: item.rowNumber,
    sku: item.sku,
    brand: item.brandName,
    name: item.name,
    status: "left_out",
    reason,
    dishId: null,
    pricePaise: item.priceResult.value,
    appPricePaise: item.appPriceResult.value,
  };
}

export function analyzeMenuRows(
  rawRows: RawMenuRow[],
  companyId: string,
): MenuAnalysisResult {
  const preParsed = rawRows.map((row) => {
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
      pickField(lookup, ["name", "dish_name", "dish", "item_name", "title"]),
      "dish name",
      corrections,
    );
    const description = readCleanString(
      pickField(lookup, ["description", "desc", "notes"]),
      "description",
      corrections,
    );
    const prepTime = readCleanString(
      pickField(lookup, ["prep_time", "preptime", "preparation_time", "prep"]),
      "prep time",
      corrections,
    );

    const priceField = pickField(lookup, [
      "price_paise",
      "pricepaise",
      "unit_price_paise",
      "unit_price",
      "unitprice",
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
      "apps_price",
      "app_price_inr",
    ]);
    const appPriceResult = parsePricePaise(appPriceField, "app price", false, corrections);

    const basePreps = parseBasePreps(
      pickField(lookup, ["bases", "base_preps", "base_preparations", "shared_bases"]),
      corrections,
    );

    const defaultAvailField = pickField(lookup, ["available", "is_available"]);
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
        specificField ?? defaultAvailField,
        specificReason,
        kitchenId,
        corrections,
      );
    });

    return {
      rowNumber: row.rowNumber,
      sku,
      brandName,
      name,
      description,
      prepTime,
      priceResult,
      appPriceResult,
      basePreps,
      availability,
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

    if (errors.length > 0 || !item.brandName || !item.name || item.priceResult.value === null) {
      rows.push(leftOutRow(item, errors.join(" ")));
      continue;
    }

    const dishKey = `${item.brandName.toLowerCase()}|${item.name.toLowerCase()}`;
    const existingRowNumber = seenDishes.get(dishKey);
    if (existingRowNumber !== undefined) {
      rows.push(
        leftOutRow(
          item,
          `Duplicate dish entry in file (already seen at row ${existingRowNumber}).`,
        ),
      );
      continue;
    }
    seenDishes.set(dishKey, item.rowNumber);

    const warnings: string[] = [];
    if (item.sku) {
      const count = skuToDishes.get(item.sku.toUpperCase())?.size ?? 0;
      if (count > 1) {
        warnings.push(
          `Duplicate SKU '${item.sku}' preserved without remapping (pending CR-001).`,
        );
      }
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
      rowNumber: item.rowNumber,
      sku: item.sku,
      brand: item.brandName,
      name: item.name,
      status,
      reason,
      dishId,
      pricePaise: item.priceResult.value,
      appPricePaise: item.appPriceResult.value,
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
      prepTime: item.prepTime,
      basePreps: item.basePreps,
      availability: item.availability,
    });
  }

  const counts = {
    total: rows.length,
    loaded: rows.filter((r) => r.status === "loaded").length,
    corrected: rows.filter((r) => r.status === "corrected").length,
    leftOut: rows.filter((r) => r.status === "left_out").length,
  };

  return { counts, rows, persistableRows };
}
