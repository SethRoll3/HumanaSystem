import { LaboratoryItem } from '../types';

const normalizeBase = (value?: string | null) =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/^laboratorios?\s*:\s*/i, '')
    .trim();

/** Clave exacta: conserva paréntesis y números para no mezclar perfiles. */
export const normalizeLabName = (value?: string | null): string =>
  normalizeBase(value).replace(/\s+/g, ' ');

/** Clave tolerante: elimina paréntesis y puntuación para nombres equivalentes. */
export const normalizeLooseLabName = (value?: string | null): string =>
  normalizeBase(value)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export interface LabPriceIndex {
  exact: Map<string, LaboratoryItem>;
  loose: Map<string, LaboratoryItem[]>;
}

export const buildLabPriceIndex = (laboratories: LaboratoryItem[]): LabPriceIndex => {
  const exact = new Map<string, LaboratoryItem>();
  const loose = new Map<string, LaboratoryItem[]>();
  laboratories.forEach(lab => {
    if (!lab?.name) return;
    const exactKey = normalizeLabName(lab.name);
    if (exactKey && !exact.has(exactKey)) exact.set(exactKey, lab);
    const looseKey = normalizeLooseLabName(lab.name);
    if (looseKey) {
      const current = loose.get(looseKey) || [];
      current.push(lab);
      loose.set(looseKey, current);
    }
  });
  return { exact, loose };
};

/**
 * Busca el precio por nombre exacto y, si no existe, por una forma tolerante.
 * Si la forma tolerante coincide con más de un examen, no adivina.
 */
export const findLaboratoryItem = (
  examName: string | undefined,
  index: LabPriceIndex
): LaboratoryItem | undefined => {
  const exactKey = normalizeLabName(examName);
  if (exactKey) {
    const exact = index.exact.get(exactKey);
    if (exact) return exact;
  }
  const looseKey = normalizeLooseLabName(examName);
  if (!looseKey) return undefined;
  const matches = index.loose.get(looseKey) || [];
  return matches.length === 1 ? matches[0] : undefined;
};

export const getLaboratoryPrice = (
  examName: string | undefined,
  index: LabPriceIndex
): number | null => {
  const lab = findLaboratoryItem(examName, index);
  return typeof lab?.price === 'number' && Number.isFinite(lab.price) ? lab.price : null;
};

export const formatQuetzales = (value?: number | null): string =>
  typeof value === 'number' && Number.isFinite(value) ? `Q${value.toFixed(2)}` : '—';
