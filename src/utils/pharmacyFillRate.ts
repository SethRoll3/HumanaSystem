/**
 * Lógica pura para calcular el fill rate de recetas contra el inventario actual.
 * Extraída de ReportsDashboard.tsx para que sea testeable de forma aislada.
 */

import { Medicine, PrescriptionItem } from '../types';
import { normalizeText } from '../services/pharmacySalesService';

/** Safe wrapper that returns '' for undefined/null input. */
function safeNormalize(value: string | undefined | null): string {
  if (!value) return '';
  return normalizeText(value);
}

export type FillBucket = '100%' | '75-99%' | '50-74%' | '25-49%' | '0-24%';

export interface MissingMedicine {
  name: string;
  timesPrescribed: number;
  currentStock: number;
  reason: 'sin_stock' | 'stock_insuficiente' | 'externo';
  isExternal: boolean;
}

export interface PharmacyFillRateResult {
  totalRecipes: number;
  buckets: Record<FillBucket, number>;
  averageRate: number;
  uniqueMedicinesPrescribed: number;
  uniqueMedicinesInternal: number;
  uniqueMedicinesExternal: number;
  totalItemsPrescribed: number;
  topPrescribed: Array<{
    name: string;
    count: number;
    isExternal: boolean;
    currentStock: number;
  }>;
  missingMedicines: MissingMedicine[];
}

const EMPTY_BUCKETS: Record<FillBucket, number> = {
  '100%': 0,
  '75-99%': 0,
  '50-74%': 0,
  '25-49%': 0,
  '0-24%': 0,
};

/**
 * Builds a medicine index from non-external inventory.
 * Keys include the Firestore id (`id:<id>`) and the normalized name so the
 * report can match a prescription by id first and by name as a fallback.
 */
export function buildInventoryStockIndex(inventory: Medicine[]): Map<string, Medicine> {
  const idx = new Map<string, Medicine>();
  for (const med of inventory) {
    if (med.isExternal) continue;
    const key = safeNormalize(med.name);
    if (key) idx.set(key, med);
    if (med.id) idx.set(`id:${med.id}`, med);
  }
  return idx;
}

/** Resolves the inventory medicine for a prescription item, id first. */
function findInventoryMedicine(
  item: PrescriptionItem,
  stockIndex: Map<string, Medicine>
): Medicine | undefined {
  if (item.medId) {
    const byId = stockIndex.get(`id:${item.medId}`);
    if (byId) return byId;
  }
  const key = safeNormalize(item.name);
  return key ? stockIndex.get(key) : undefined;
}

/** Returns 0..1 ratio of fillability for one prescription, or null if empty. */
export function calculateRecipeFillRate(
  prescription: PrescriptionItem[],
  stockIndex: Map<string, Medicine>
): number | null {
  if (!prescription || prescription.length === 0) return null;
  let totalRatio = 0;
  for (const item of prescription) {
    if (item.isExternal) continue;
    const inv = findInventoryMedicine(item, stockIndex);
    if (!inv || (inv.stock || 0) <= 0) continue;
    const qty = item.quantity || 1;
    totalRatio += Math.min(1, (inv.stock || 0) / qty);
  }
  return totalRatio / prescription.length;
}

/** Returns the bucket for a given fill rate (0..1). */
export function bucketize(rate: number): FillBucket {
  const pct = rate * 100;
  if (pct >= 100) return '100%';
  if (pct >= 75) return '75-99%';
  if (pct >= 50) return '50-74%';
  if (pct >= 25) return '25-49%';
  return '0-24%';
}

interface MedicineCounterEntry {
  count: number;
  isExternal: boolean;
  originalName: string;
  medId?: string;
}

interface MissingTrackerEntry {
  timesPrescribed: number;
  isExternal: boolean;
  originalName: string;
  medId?: string;
  hasShortage: boolean;
}

/**
 * Aggregates fill rate across all consultations and returns the full result.
 * - `totalRecipes`: count of consultations with a prescription
 * - `uniqueMedicinesPrescribed`: distinct medicine names in the period (unique count)
 * - `topPrescribed`: top 10 medicines by number of recipes, with current stock
 * - `missingMedicines`: medicines that were short at least once in the period
 */
export function calculatePharmacyFillRate(
  consultations: Array<{ prescription?: PrescriptionItem[] }>,
  inventory: Medicine[]
): PharmacyFillRateResult {
  const stockIndex = buildInventoryStockIndex(inventory);
  const buckets: Record<FillBucket, number> = { ...EMPTY_BUCKETS };
  const medicineNameSet = new Set<string>();
  const medicineNamesInternal = new Set<string>();
  const medicineNamesExternal = new Set<string>();
  const medCounter = new Map<string, MedicineCounterEntry>();
  const missingTracker = new Map<string, MissingTrackerEntry>();
  let totalRecipes = 0;
  let totalItems = 0;
  let totalRate = 0;
  let recipeCount = 0;

  for (const c of consultations) {
    if (!c.prescription || c.prescription.length === 0) continue;
    totalRecipes++;
    const rate = calculateRecipeFillRate(c.prescription, stockIndex);
    if (rate !== null) {
      totalRate += rate;
      recipeCount++;
      buckets[bucketize(rate)]++;
    }
    const seenInRecipe = new Set<string>();
    for (const item of c.prescription) {
      totalItems += item.quantity || 1;
      const originalName = (item.name || '').trim();
      if (!originalName) continue;
      const key = safeNormalize(originalName);
      if (!medicineNameSet.has(key)) {
        medicineNameSet.add(key);
        if (item.isExternal) medicineNamesExternal.add(key);
        else medicineNamesInternal.add(key);
      }

      // Top 10: count the medicine once per recipe, even if it appears in
      // more than one prescription group.
      const existing = medCounter.get(key) || {
        count: 0,
        isExternal: false,
        originalName,
        medId: item.medId,
      };
      if (!seenInRecipe.has(key)) {
        existing.count += 1;
        seenInRecipe.add(key);
      }
      existing.isExternal = existing.isExternal || !!item.isExternal;
      if (!existing.medId && item.medId) existing.medId = item.medId;
      // Prefer the longest original name (more readable)
      if (originalName.length > existing.originalName.length) {
        existing.originalName = originalName;
      }
      medCounter.set(key, existing);

      // Missing meds: count every occurrence, but only show medicines that
      // were actually short at least once (or are external).
      const qty = item.quantity || 1;
      const miss = missingTracker.get(key) || {
        timesPrescribed: 0,
        isExternal: false,
        originalName,
        medId: item.medId,
        hasShortage: false,
      };
      miss.timesPrescribed += 1;
      if (!miss.medId && item.medId) miss.medId = item.medId;
      if (originalName.length > miss.originalName.length) {
        miss.originalName = originalName;
      }
      if (item.isExternal) {
        miss.isExternal = true;
        miss.hasShortage = true;
      } else {
        const inv = findInventoryMedicine(item, stockIndex);
        const stock = inv ? (inv.stock || 0) : 0;
        if (stock < qty) miss.hasShortage = true;
      }
      missingTracker.set(key, miss);
    }
  }

  const topPrescribed = Array.from(medCounter.entries())
    .map(([key, info]) => {
      const inv = (info.medId ? stockIndex.get(`id:${info.medId}`) : undefined) ?? stockIndex.get(key);
      return {
        name: info.originalName,
        count: info.count,
        isExternal: info.isExternal,
        currentStock: inv ? inv.stock || 0 : 0,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Build missing medicines list
  const missingMedicines: MissingMedicine[] = Array.from(missingTracker.entries())
    .filter(([, info]) => info.hasShortage)
    .map(([key, info]) => {
      const inv = (info.medId ? stockIndex.get(`id:${info.medId}`) : undefined) ?? stockIndex.get(key);
      const currentStock = inv ? (inv.stock || 0) : 0;
      const reason: MissingMedicine['reason'] = info.isExternal
        ? 'externo'
        : currentStock <= 0 ? 'sin_stock' : 'stock_insuficiente';
      return {
        name: info.originalName,
        timesPrescribed: info.timesPrescribed,
        currentStock,
        reason,
        isExternal: info.isExternal,
      };
    })
    .sort((a, b) => {
      // External first, then most prescribed
      if (a.isExternal !== b.isExternal) return a.isExternal ? -1 : 1;
      return b.timesPrescribed - a.timesPrescribed || a.name.localeCompare(b.name, 'es');
    });

  return {
    totalRecipes,
    buckets,
    averageRate: recipeCount > 0 ? totalRate / recipeCount : 0,
    uniqueMedicinesPrescribed: medicineNameSet.size,
    uniqueMedicinesInternal: medicineNamesInternal.size,
    uniqueMedicinesExternal: medicineNamesExternal.size,
    totalItemsPrescribed: totalItems,
    topPrescribed,
    missingMedicines,
  };
}

// ---------------------------------------------------------------------------
// Weekly Fill Rate — para comparativa semana a semana
// ---------------------------------------------------------------------------

export interface WeeklyFillRate {
  weekKey: string;
  weekLabel: string;
  totalRecipes: number;
  completeRecipes: number;
  completeRate: number;
  averageRate: number;
  totalItems: number;
}

/** ISO week key using Guatemala's calendar date (UTC-6, no DST). */
function getIsoWeekKey(date: Date): string {
  const gt = new Date(date.getTime() - 6 * 60 * 60 * 1000);
  const temp = new Date(Date.UTC(gt.getUTCFullYear(), gt.getUTCMonth(), gt.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getIsoWeekRange(weekKey: string): { start: Date; end: Date; label: string } {
  const [yearStr, weekStr] = weekKey.split('-W');
  const year = parseInt(yearStr, 10);
  const week = parseInt(weekStr, 10);

  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayOfWeek = jan4.getUTCDay() || 7;
  const weekStart = new Date(jan4);
  weekStart.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1 + (week - 1) * 7);
  weekStart.setUTCHours(0, 0, 0, 0);

  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekStart.getUTCDate() + 6);
  weekEnd.setUTCHours(23, 59, 59, 999);

  const fmt = (d: Date) =>
    d.toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: 'numeric', month: 'short' });

  return { start: weekStart, end: weekEnd, label: `${fmt(weekStart)} – ${fmt(weekEnd)}` };
}

/**
 * Calcula el fill rate semana a semana para un rango de fechas dado.
 * Retorna un array ordenado cronológicamente con el % de recetas completas por semana.
 */
export function calculateWeeklyFillRate(
  consultations: Array<{ date: number; prescription?: PrescriptionItem[] }>,
  inventory: Medicine[],
  rangeStart: Date,
  rangeEnd: Date
): WeeklyFillRate[] {
  const stockIndex = buildInventoryStockIndex(inventory);

  const weekMap = new Map<string, { recipes: number; complete: number; totalRate: number; rateCount: number; totalItems: number }>();

  for (const c of consultations) {
    if (!c.date) continue;
    const cDate = new Date(c.date);
    if (cDate < rangeStart || cDate > rangeEnd) continue;
    if (!c.prescription || c.prescription.length === 0) continue;

    const wk = getIsoWeekKey(cDate);
    if (!weekMap.has(wk)) {
      weekMap.set(wk, { recipes: 0, complete: 0, totalRate: 0, rateCount: 0, totalItems: 0 });
    }
    const w = weekMap.get(wk)!;
    w.recipes++;

    const rate = calculateRecipeFillRate(c.prescription, stockIndex);
    if (rate !== null) {
      w.totalRate += rate;
      w.rateCount++;
      if (rate >= 1) w.complete++;
    }
    for (const item of c.prescription) {
      w.totalItems += item.quantity || 1;
    }
  }

  const result: WeeklyFillRate[] = Array.from(weekMap.entries())
    .map(([weekKey, data]) => {
      const range = getIsoWeekRange(weekKey);
      return {
        weekKey,
        weekLabel: range.label,
        totalRecipes: data.recipes,
        completeRecipes: data.complete,
        completeRate: data.recipes > 0 ? data.complete / data.recipes : 0,
        averageRate: data.rateCount > 0 ? data.totalRate / data.rateCount : 0,
        totalItems: data.totalItems,
      };
    })
    .sort((a, b) => a.weekKey.localeCompare(b.weekKey));

  return result;
}
