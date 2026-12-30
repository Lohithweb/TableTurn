
import type {
  Dish,
  OrderService,
  OrderReceipt,
  KitchenRecoveryResponse,
} from '../types/order';

const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function request<T>(
  path: string,
  data?: unknown,
  method: 'GET' | 'POST' = 'GET',
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(
      base + path,
      data === undefined
        ? {}
        : {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          },
    );
  } catch {
    throw new Error(
      data
        ? 'Connection lost. Check whether the order was saved before resubmitting.'
        : 'Cannot reach the menu API. Check the server and refresh.',
    );
  }

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(result?.message || 'API error ' + response.status);
  }

  if (result === null) {
    throw new Error('Invalid API response. Check the API address.');
  }

  return result as T;
}

export async function recoverKitchenOrders(
  kitchenId: string,
  afterId?: string,
  knownOrderIds: string[] = [],
): Promise<KitchenRecoveryResponse> {
  const params = new URLSearchParams();

  if (afterId) {
    params.set('afterId', afterId);
  }

  if (knownOrderIds.length > 0) {
    params.set('knownOrderIds', knownOrderIds.join(','));
  }

  const query = params.toString() ? `?${params.toString()}` : '';

  const result = await request<KitchenRecoveryResponse>(
    '/api/kitchens/' +
      encodeURIComponent(kitchenId) +
      '/orders/recovery' +
      query,
  );

  if (
    !result ||
    !Array.isArray(result.newTickets) ||
    !Array.isArray(result.refreshedTickets)
  ) {
    throw new Error('Unexpected kitchen recovery response.');
  }

  const allTickets = [
    ...result.newTickets,
    ...result.refreshedTickets,
  ];

  if (
    allTickets.some(
      (ticket) =>
        !ticket?.orderId ||
        ticket.kitchenId !== kitchenId ||
        typeof ticket.createdAt !== 'string' ||
        !Array.isArray(ticket.items),
    )
  ) {
    throw new Error('Unexpected kitchen recovery ticket.');
  }

  return result;
}

export const orderService: OrderService = {
  async getMenu(kitchenId) {
    const menu = await request<Dish[]>(
      '/api/kitchens/' + encodeURIComponent(kitchenId) + '/dishes',
    );

    if (
      !Array.isArray(menu) ||
      menu.some(
        (dish) =>
          !dish?.id ||
          typeof dish.name !== 'string' ||
          !Number.isSafeInteger(dish.pricePaise) ||
          typeof dish.available !== 'boolean',
      )
    ) {
      throw new Error('Unexpected menu response.');
    }

    return menu;
  },

  async createOrder(input) {
    const receipt = await request<OrderReceipt>(
      '/api/orders',
      input,
      'POST',
    );

    if (
      !receipt.orderId ||
      receipt.source !== input.source ||
      receipt.kitchenId !== input.kitchenId ||
      !Number.isSafeInteger(receipt.totalPaise) ||
      !Array.isArray(receipt.items)
    ) {
      throw new Error(
        'Check the saved order before resubmitting. Receipt format differs from the API contract.',
      );
    }

    return receipt;
  },
};
