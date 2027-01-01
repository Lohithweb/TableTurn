import type { Dish, OrderService, OrderReceipt } from '../types/order';

const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
async function request<T>(path: string, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(base + path, data === undefined ? {} : {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data)
    });
  } catch {
    throw new Error(data ? 'Connection lost. Check whether the order was saved before resubmitting.' : 'Cannot reach the menu API. Check the server and refresh.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.message || 'API error ' + response.status);
  if (result === null) throw new Error('Invalid API response. Check the API address.');
  return result as T;
}
export async function recoverKitchenOrders(
  kitchenId: string,
  afterId?: string,
): Promise<OrderReceipt[]> {
  const query = afterId
    ? '?afterId=' + encodeURIComponent(afterId)
    : '';

  const tickets = await request<OrderReceipt[]>(
    '/api/kitchens/' +
      encodeURIComponent(kitchenId) +
      '/orders/recovery' +
      query,
  );

  if (
    !Array.isArray(tickets) ||
    tickets.some(
      (ticket) =>
        !ticket?.orderId ||
        ticket.kitchenId !== kitchenId ||
        typeof ticket.createdAt !== 'string' ||
        !Array.isArray(ticket.items),
    )
  ) {
    throw new Error('Unexpected kitchen recovery response.');
  }

  return tickets;
}
export const orderService: OrderService = {
  async getMenu(kitchenId) {
    const menu = await request<Dish[]>('/api/kitchens/'+encodeURIComponent(kitchenId)+'/dishes');
    if(!Array.isArray(menu) || menu.some(d=>!d?.id || typeof d.name!=='string' ||
      !Number.isSafeInteger(d.pricePaise) || typeof d.available!=='boolean')) throw new Error('Unexpected menu response.');
    return menu;
  },
  async createOrder(input) {
    const receipt = await request<OrderReceipt>('/api/orders',input);
    if (!receipt.orderId || receipt.source!==input.source || receipt.kitchenId!==input.kitchenId ||
      !Number.isSafeInteger(receipt.totalPaise) || !Array.isArray(receipt.items))
      throw new Error('Check the saved order before resubmitting. Receipt format differs from the API contract.');
    return receipt;
  }
};
