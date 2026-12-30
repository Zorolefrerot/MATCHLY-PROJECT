import type { Product } from '../types';
export function filterInventory(products: Product[], search: string, stockFilter: 'all' | 'low' | 'out'): Product[];
