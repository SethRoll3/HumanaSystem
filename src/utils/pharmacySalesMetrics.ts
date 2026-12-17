import { Medicine } from '../types';
import { PharmacySaleRow, normalizeText } from '../services/pharmacySalesService';

export interface PharmacySalesSummary {
  units: number;
  revenue: number;
  margin: number | null;
  costCoverage: number;
  productRows: number;
}

export const calculatePharmacySalesSummary = (
  rows: PharmacySaleRow[],
  catalog: Medicine[],
): PharmacySalesSummary => {
  const productRows = rows.filter(row => !row.isDiscount);
  const catalogCostByKey = new Map<string, number>();
  catalog.forEach(medicine => {
    if (typeof medicine.cost !== 'number' || !Number.isFinite(medicine.cost)) return;
    if (medicine.code) catalogCostByKey.set(`code:${normalizeText(medicine.code)}`, medicine.cost);
    if (medicine.name) catalogCostByKey.set(`name:${normalizeText(medicine.name)}`, medicine.cost);
  });

  let units = 0;
  let knownCost = 0;
  let matchedCostRows = 0;
  productRows.forEach(row => {
    const quantity = row.quantity || 1;
    units += quantity;
    const productCode = normalizeText(row.productCode || '');
    const productName = normalizeText(row.product || '');
    const cost = (productCode ? catalogCostByKey.get(`code:${productCode}`) : undefined) ??
      (productName ? catalogCostByKey.get(`name:${productName}`) : undefined);
    if (cost !== undefined) {
      knownCost += cost * quantity;
      matchedCostRows += 1;
    }
  });

  const revenue = rows.reduce((sum, row) => sum + (row.totalPriceSinIva || row.total || 0), 0);
  const costCoverage = productRows.length ? matchedCostRows / productRows.length * 100 : 0;
  return {
    units,
    revenue,
    margin: productRows.length > 0 && matchedCostRows === productRows.length ? revenue - knownCost : null,
    costCoverage,
    productRows: productRows.length,
  };
};
