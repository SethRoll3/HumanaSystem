import { describe, expect, it } from 'vitest';
import { Medicine } from '../types';
import { PharmacySaleRow } from '../services/pharmacySalesService';
import { calculatePharmacySalesSummary } from '../utils/pharmacySalesMetrics';

describe('calculatePharmacySalesSummary', () => {
  it('totals sold units and revenue, and estimates margin when every SKU has a cost', () => {
    const rows: PharmacySaleRow[] = [
      { productCode: 'FAR-1', product: 'Producto A', quantity: 2, totalPriceSinIva: 30 },
      { productCode: 'DES', product: 'Descuento', quantity: 1, totalPriceSinIva: -3, isDiscount: true },
    ];
    const catalog = [{ id: '1', code: 'far-1', name: 'Producto A', cost: 8 } as Medicine];

    expect(calculatePharmacySalesSummary(rows, catalog)).toEqual({
      units: 2,
      revenue: 27,
      margin: 11,
      costCoverage: 100,
      productRows: 1,
    });
  });

  it('does not report a complete margin when a sold product has no catalog cost', () => {
    const rows: PharmacySaleRow[] = [
      { productCode: 'UNKNOWN', product: 'Producto externo', quantity: 1, total: 12 },
    ];

    expect(calculatePharmacySalesSummary(rows, [])).toMatchObject({
      units: 1,
      revenue: 12,
      margin: null,
      costCoverage: 0,
      productRows: 1,
    });
  });
});
