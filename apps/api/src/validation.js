export function normalizeLines(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 50) throw new Error('Lista de produse trebuie să conțină 1–50 poziții.');
  const merged = new Map();
  for (const row of input) {
    const sku = typeof row?.sku === 'string' ? row.sku.trim().toUpperCase() : '';
    const size = typeof row?.size === 'string' ? row.size.trim().toUpperCase() : '';
    const qty = row?.quantity;
    if (!/^[A-Z0-9][A-Z0-9_./-]{0,63}$/.test(sku) || !/^[A-Z0-9][A-Z0-9_./-]{0,31}$/.test(size) || !Number.isSafeInteger(qty) || qty < 1 || qty > 10000) {
      throw new Error('SKU, mărimea sau cantitatea nu sunt valide.');
    }
    const key = JSON.stringify([sku,size]);
    const sum = (merged.get(key)?.quantity ?? 0) + qty;
    if (sum > 10000) throw new Error('Cantitate totală prea mare pentru o poziție.');
    merged.set(key,{sku,size,quantity:sum});
  }
  return [...merged.values()].sort((a,b)=>a.sku.localeCompare(b.sku)||a.size.localeCompare(b.size));
}
export function normalizeStock(row) {
  const [line] = normalizeLines([{sku:row?.sku,size:row?.size,quantity:row?.quantity}]);
  return line;
}
