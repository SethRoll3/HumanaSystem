import { describe, expect, it } from 'vitest';
import { LaboratoryItem } from '../types';
import {
  buildLabPriceIndex,
  findLaboratoryItem,
  formatQuetzales,
  getLaboratoryPrice,
  normalizeLabName,
  normalizeLooseLabName,
} from '../utils/labPricing';

const lab = (name: string, price: number): LaboratoryItem => ({ id: name, name, price });

describe('labPricing', () => {
  it('normaliza mayúsculas, acentos y el prefijo Laboratorios', () => {
    expect(normalizeLabName('  LABORATORIOS: Glucosa en Ayunas ')).toBe('glucosa en ayunas');
    expect(normalizeLooseLabName('Glucosa (ayunas)')).toBe('glucosa');
  });

  it('encuentra el precio por nombre exacto sin importar mayúsculas o acentos', () => {
    const index = buildLabPriceIndex([lab('Hematología Completa', 125)]);
    expect(getLaboratoryPrice('HEMATOLOGIA COMPLETA', index)).toBe(125);
  });

  it('usa la forma tolerante cuando el nombre trae paréntesis', () => {
    const index = buildLabPriceIndex([lab('Glucosa en ayunas', 40)]);
    const match = findLaboratoryItem('Glucosa en ayunas (pre)', index);
    expect(match?.name).toBe('Glucosa en ayunas');
  });

  it('no adivina si la forma tolerante coincide con varios exámenes', () => {
    const index = buildLabPriceIndex([lab('Glucosa (pre)', 40), lab('Glucosa (post)', 45)]);
    expect(findLaboratoryItem('Glucosa', index)).toBeUndefined();
    expect(getLaboratoryPrice('Glucosa', index)).toBeNull();
  });

  it('devuelve null cuando el examen no existe o no tiene precio', () => {
    const index = buildLabPriceIndex([{ id: 'x', name: 'Creatinina', price: Number.NaN }]);
    expect(getLaboratoryPrice('Creatinina', index)).toBeNull();
    expect(getLaboratoryPrice('Examen inexistente', index)).toBeNull();
  });

  it('formatea quetzales con dos decimales', () => {
    expect(formatQuetzales(125)).toBe('Q125.00');
    expect(formatQuetzales(null)).toBe('—');
  });
});
