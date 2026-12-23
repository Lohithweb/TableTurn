// Approved order sources (source classification only; no dine-in workflow).
export const ORDER_SOURCES = [
  { value: 'COUNTER', label: 'Counter' },
  { value: 'CAPTAIN', label: 'Captain' },
  { value: 'TABLE_QR', label: 'Table QR' },
  { value: 'ORDER_DESK', label: 'Order desk' },
] as const;

export type OrderSource = (typeof ORDER_SOURCES)[number]['value'];
export type KitchenId = string;
export type Brand = string;

export type Kitchen = {
  id: KitchenId;
  companyId: string;
  outletId: string;
  outletName: string;
  code: string;
  name: string;
};

export type Dish = {
  id: string;
  name: string;
  brandId?: string;
  brand: Brand;
  description?: string | null;
  sku?: string | null;
  // Server-authoritative integer minor units: paise, not floating-point rupees.
  pricePaise: number;
  currencyCode?: string;
  available: boolean;
};

export type OrderItemInput = { dishId: string; quantity: number };

export type CreateOrderRequest = {
  source: OrderSource;
  kitchenId: KitchenId;
  items: OrderItemInput[];
};

export type OrderItemReceipt = OrderItemInput & {
  id?: string;
  name: string;
  brandId?: string;
  brand?: string;
  unitPricePaise: number;
  lineTotalPaise: number;
};

export type OrderReceipt = {
  orderId: string;
  companyId: string;
  source: OrderSource;
  kitchenId: KitchenId;
  kitchenName?: string;
  status: string;
  currencyCode: string;
  items: OrderItemReceipt[];
  totalPaise: number;
  createdAt?: string;
  updatedAt?: string;
};

export interface OrderService {
  getKitchens(): Promise<Kitchen[]>;
  getMenu(kitchenId: KitchenId): Promise<Dish[]>;
  createOrder(input: CreateOrderRequest): Promise<OrderReceipt>;
  getOrder(orderId: string): Promise<OrderReceipt>;
}
