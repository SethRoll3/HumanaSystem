import { describe, expect, it } from 'vitest';
import { LaboratoryItem, Medicine, PrescriptionItem } from '../types';
import {
  buildAmiguisLabRecords,
  buildAmiguisMedicationRecords,
  sumLabTotal,
  sumMedicationTotal,
} from '../utils/amiguisSession';

const medicine = (overrides: Partial<Medicine>): Medicine => ({
  id: overrides.id || overrides.name || 'med',
  name: overrides.name || 'Medicamento',
  stock: 0,
  units_per_box: 1,
  price: 0,
  presentation: 'Caja',
  ...overrides,
});

const prescriptionItem = (overrides: Partial<PrescriptionItem>): PrescriptionItem => ({
  medId: overrides.name || 'med',
  name: overrides.name || 'Medicamento',
  quantity: 1,
  dosage: 'Una vez al día',
  duration_days: 30,
  isExternal: false,
  ...overrides,
});

describe('sesión de Amiguis', () => {
  it('clasifica medicamentos y solo exige decisión para internos con stock suficiente', () => {
    const inventory = [
      medicine({ name: 'Con stock', stock: 10, price: 5 }),
      medicine({ name: 'Sin stock', stock: 0, price: 3 }),
      medicine({ name: 'Poco stock', stock: 1, price: 4 }),
    ];
    const prescription = [
      prescriptionItem({ name: 'Con stock', quantity: 2 }),
      prescriptionItem({ name: 'Sin stock', quantity: 1 }),
      prescriptionItem({ name: 'Poco stock', quantity: 3 }),
      prescriptionItem({ name: 'Externo', isExternal: true }),
      prescriptionItem({ name: 'No catalogado', quantity: 1 }),
    ];

    const records = buildAmiguisMedicationRecords({ prescription, inventory });

    expect(records[0].availability).toBe('available');
    expect(records[0].requiresDecision).toBe(true);
    expect(records[0].price).toBe(5);
    expect(records[0].totalPrice).toBe(10);
    expect(records[1].availability).toBe('out_of_stock');
    expect(records[1].requiresDecision).toBe(false);
    expect(records[2].availability).toBe('low_stock');
    expect(records[2].requiresDecision).toBe(false);
    expect(records[3].availability).toBe('external');
    expect(records[4].availability).toBe('not_found');
    expect(sumMedicationTotal(records)).toBe(25);
  });

  it('conserva la decisión y el motivo opcional al reconstruir la sesión', () => {
    const inventory = [medicine({ name: 'Con stock', stock: 10, price: 5 })];
    const prescription = [prescriptionItem({ name: 'Con stock', quantity: 2 })];
    const key = '0:Con stock';

    const records = buildAmiguisMedicationRecords({
      prescription,
      inventory,
      decisions: { [key]: { taken: false, notTakenReason: 'Prefirió comprarlo fuera' } },
    });

    expect(records[0].key).toBe(key);
    expect(records[0].taken).toBe(false);
    expect(records[0].notTakenReason).toBe('Prefirió comprarlo fuera');
  });

  it('calcula precios de laboratorio con el mismo catálogo de Amiguis', () => {
    const laboratories = [
      { id: 'lab-1', name: 'Hemograma', price: 125 } as LaboratoryItem,
    ];
    const labs = buildAmiguisLabRecords([
      { id: 'group-1', pathology: 'Control', exams: ['Hemograma', 'Examen sin precio'] },
    ], laboratories);

    expect(labs).toHaveLength(2);
    expect(labs[0].price).toBe(125);
    expect(labs[1].price).toBeNull();
    expect(sumLabTotal(labs)).toBe(125);
  });
});
