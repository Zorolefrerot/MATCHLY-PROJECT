import test from 'node:test';
import assert from 'node:assert/strict';
import { filterInventory } from '../shopflow/src/utils/inventoryFilter.mjs';

const products = [
  { name: 'Savon', category: 'Entretien', collectionName: 'Maison', stock: 8, minStockAlert: 2 },
  { name: 'Riz', category: 'Alimentation', stock: 2, minStockAlert: 2 },
  { name: 'Lait', category: 'Alimentation', stock: 0, minStockAlert: 1 },
];
test('inventory search matches names, categories and collections without mutating data', () => {
  assert.deepEqual(filterInventory(products, '  MAISON ', 'all').map((p) => p.name), ['Savon']);
  assert.deepEqual(filterInventory(products, 'alimentation', 'all').map((p) => p.name), ['Riz', 'Lait']);
  assert.equal(products.length, 3);
});
test('stock filters combine with search and include unavailable items in low stock', () => {
  assert.deepEqual(filterInventory(products, '', 'low').map((p) => p.name), ['Riz', 'Lait']);
  assert.deepEqual(filterInventory(products, '', 'out').map((p) => p.name), ['Lait']);
  assert.deepEqual(filterInventory(products, 'riz', 'out'), []);
});
