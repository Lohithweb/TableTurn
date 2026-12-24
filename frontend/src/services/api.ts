import { demoMenu, KITCHENS } from '../mocks/menuData';
import { ORDER_SOURCES, type OrderService, type OrderReceipt } from '../types/order';

let demoSequence = 0;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// MOCK ONLY: runs in the browser; not an HTTP API or a database.
// Replace this implementation after the real API contract and authentication are agreed.
// It recomputes fixture prices for the preview. This does not prove server-side security.
export const orderService: OrderService = {
  async getMenu(kitchenId) {
    await wait(100);
    if (!KITCHENS.some(kitchen => kitchen.id === kitchenId)) throw new Error('Unknown demo kitchen.');
    return demoMenu(kitchenId);
  },
  async createOrder(input) {
    await wait(350);
    if (!ORDER_SOURCES.some(source => source.value === input.source)) throw new Error('Select a valid source.');
    if (!KITCHENS.some(kitchen => kitchen.id === input.kitchenId)) throw new Error('Select a valid kitchen.');
    if (input.items.length === 0) throw new Error('Add at least one item.');
    const menu = demoMenu(input.kitchenId);
    const unique = new Set<string>();
    const items: OrderReceipt['items'] = input.items.map(item => {
      if (unique.has(item.dishId)) throw new Error('Duplicate dish.');
      unique.add(item.dishId);
      const dish = menu.find(d => d.id === item.dishId);
      if (!dish || !dish.available) throw new Error('A selected item is unavailable.');
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
        throw new Error('Quantity must be a whole number between 1 and 99.');
      }
      return {
        dishId: dish.id, name: dish.name, quantity: item.quantity,
        unitPricePaise: dish.pricePaise, lineTotalPaise: dish.pricePaise * item.quantity,
      };
    });
    return {
      orderId: 'DEMO-' + String(++demoSequence).padStart(4, '0'),
      source: input.source, kitchenId: input.kitchenId,
      status: 'DEMO_CREATED', items, totalPaise: items.reduce((sum, item) => sum + item.lineTotalPaise, 0),
    };
  },
};
