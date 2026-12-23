import type {
  Dish,
  Kitchen,
  OrderReceipt,
  OrderService,
} from '../types/order';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

type ApiErrorBody = {
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
};

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const errorBody = (await response.json()) as ApiErrorBody;
      message = errorBody.error?.message || errorBody.message || message;
    } catch {
      // Keep generic HTTP error message when response body is not JSON.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const orderService: OrderService = {
  async getKitchens() {
    const data = await requestJson<{ kitchens: Kitchen[] }>('/api/kitchens');
    return data.kitchens;
  },

  async getMenu(kitchenId) {
    if (!kitchenId.trim()) {
      throw new Error('Select a valid kitchen.');
    }
    const data = await requestJson<{ dishes: Dish[] }>(
      `/api/kitchens/${encodeURIComponent(kitchenId)}/dishes`
    );
    // Display only available dishes returned by the backend.
    return data.dishes.filter((dish) => dish.available);
  },

  async createOrder(input) {
    if (!input.items.length) {
      throw new Error('Add at least one item.');
    }
    // Never send client-calculated prices or totals; backend computes them authoritatively.
    const payload = {
      source: input.source,
      kitchenId: input.kitchenId,
      items: input.items.map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
      })),
    };
    return requestJson<OrderReceipt>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getOrder(orderId) {
    return requestJson<OrderReceipt>(
      `/api/orders/${encodeURIComponent(orderId)}`
    );
  },
};
