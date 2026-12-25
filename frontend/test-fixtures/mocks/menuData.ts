import type { Dish, KitchenId } from '../types/order';

// Synthetic fixtures only. These are NOT approved client prices, SKUs, or live availability.
const fixtures: Omit<Dish, 'available'>[] = [
  { id: 'demo-1', name: 'Butter chicken rice bowl', brand: 'Bowlful', pricePaise: 22000 },
  { id: 'demo-2', name: 'Paneer makhani rice bowl', brand: 'Bowlful', pricePaise: 18000 },
  { id: 'demo-3', name: 'Ghee rice chicken bowl', brand: 'Bowlful', pricePaise: 21000 },
  { id: 'demo-4', name: 'Chicken wrap', brand: 'WrapStreet', pricePaise: 16000 },
  { id: 'demo-5', name: 'Paneer tikka wrap', brand: 'WrapStreet', pricePaise: 15000 },
  { id: 'demo-6', name: 'Mushroom pepper wrap', brand: 'WrapStreet', pricePaise: 14500 },
  { id: 'demo-7', name: 'Veg mini thali', brand: 'Desi Dabba', pricePaise: 17000 },
  { id: 'demo-8', name: 'Veg deluxe thali', brand: 'Desi Dabba', pricePaise: 23000 },
  { id: 'demo-9', name: 'Chicken thali', brand: 'Desi Dabba', pricePaise: 25000 },
];
export const KITCHENS: { id: KitchenId; label: string }[] = [
  { id: 'HSR', label: 'HSR Layout' }, { id: 'WHITEFIELD', label: 'Whitefield' },
];
export function demoMenu(kitchenId: KitchenId): Dish[] {
  return fixtures.map(dish => ({
    ...dish,
    available: kitchenId === 'HSR' ? dish.id !== 'demo-6' : dish.id !== 'demo-3',
  }));
}
