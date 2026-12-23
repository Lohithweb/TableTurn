export const ORDER_SOURCES = [
  "COUNTER",
  "CAPTAIN",
  "TABLE_QR",
  "ORDER_DESK",
] as const;

export type OrderSource = (typeof ORDER_SOURCES)[number];

export const INITIAL_ORDER_STATUS = "CREATED";
export const MIN_ITEM_QUANTITY = 1;
export const MAX_ITEM_QUANTITY = 99;

export function isValidOrderSource(value: unknown): value is OrderSource {
  return (
    typeof value === "string" &&
    (ORDER_SOURCES as readonly string[]).includes(value)
  );
}

export function isValidQuantity(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_ITEM_QUANTITY &&
    value <= MAX_ITEM_QUANTITY
  );
}
