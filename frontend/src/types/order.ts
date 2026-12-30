export const ORDER_SOURCES = [
  { value: "COUNTER", label: "Counter" },
  { value: "CAPTAIN", label: "Captain" },
  { value: "TABLE_QR", label: "Table QR" },
  { value: "ORDER_DESK", label: "Order desk" },
] as const;

export type OrderSource = (typeof ORDER_SOURCES)[number]["value"];
export type KitchenId = "HSR" | "WHITEFIELD";
export type Brand = "Bowlful" | "WrapStreet" | "Desi Dabba";
export type Dish = {
  id: string;
  name: string;
  brand: Brand;
  // Integer minor units: paise, not floating-point rupees.
  pricePaise: number;
  available: boolean;
  appPricePaise: number | null;
  bases: string[];
  prepTime: string | null;
};
export type OrderItemInput = { dishId: string; quantity: number };
export type CreateOrderRequest = {
  priceChannel: "OWN_SITE" | "APPS";
  source: OrderSource;
  kitchenId: KitchenId;
  items: OrderItemInput[];
};
export type OrderItemReceipt = OrderItemInput & {
  name: string;
  unitPricePaise: number;
  lineTotalPaise: number;
};
export type OrderReceipt = {
  orderId: string;
  priceChannel: "OWN_SITE" | "APPS";
  source: OrderSource;
  kitchenId: KitchenId;
  status: string;
  createdAt: string;
  items: OrderItemReceipt[];
  totalPaise: number;
};
export interface OrderService {
  getMenu(kitchenId: KitchenId): Promise<Dish[]>;
  createOrder(input: CreateOrderRequest): Promise<OrderReceipt>;
}
export type KitchenRecoveryResponse = {
  newTickets: OrderReceipt[];
  refreshedTickets: OrderReceipt[];
};
[System.IO.File]::AppendAllText(
  (Resolve-Path "frontend/src/types/order.ts"),
  [Environment]::NewLine
)