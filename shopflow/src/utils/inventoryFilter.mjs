/** Filter existing merchant data without mutating the original list. */
export function filterInventory(products, search, stockFilter) {
  const term = search.trim().toLocaleLowerCase();
  return products.filter((product) => {
    const matchesSearch = [product.name, product.category, product.collectionName || '']
      .some((value) => value.toLocaleLowerCase().includes(term));
    const matchesStock = stockFilter === 'all' ||
      (stockFilter === 'out' ? product.stock <= 0 : product.stock <= product.minStockAlert);
    return matchesSearch && matchesStock;
  });
}
