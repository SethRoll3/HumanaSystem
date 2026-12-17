import type { AnnualBusinessGoals } from '../types';

type AnnualGoalValues = Pick<AnnualBusinessGoals,
  | 'firstConsultations'
  | 'targetConsultations'
  | 'pharmacyUnits'
  | 'pharmacyRevenue'
  | 'pharmacyMarginPercent'
  | 'diagnosticUnits'
  | 'diagnosticRevenue'
  | 'diagnosticMarginPercent'
>;

const COUNT_GOAL_FIELDS: Array<keyof AnnualGoalValues> = [
  'firstConsultations',
  'targetConsultations',
  'pharmacyUnits',
  'diagnosticUnits',
];

export const validateAnnualGoalValues = (goals: AnnualGoalValues): string | null => {
  if (Object.values(goals).some(value => !Number.isFinite(value) || value < 0)) {
    return 'Las metas deben ser números iguales o mayores que cero.';
  }
  if (COUNT_GOAL_FIELDS.some(field => !Number.isInteger(goals[field]))) {
    return 'Las metas de consultas, unidades y exámenes deben ser números enteros.';
  }
  if (goals.pharmacyMarginPercent > 100 || goals.diagnosticMarginPercent > 100) {
    return 'Los porcentajes de margen deben estar entre 0 y 100.';
  }
  return null;
};

const parseDateOnly = (date: string): Date => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

export const getBusinessDayWeight = (date: Date): number => {
  const day = date.getUTCDay();
  if (day === 0) return 0;
  return day === 6 ? 0.5 : 1;
};

export const getWeightedBusinessDays = (start: string, end: string): number => {
  if (!start || !end || start > end) return 0;
  const cursor = parseDateOnly(start);
  const lastDate = parseDateOnly(end);
  let total = 0;
  while (cursor <= lastDate) {
    total += getBusinessDayWeight(cursor);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return total;
};

export const getWeightedBusinessDaysInYear = (year: number): number =>
  getWeightedBusinessDays(`${year}-01-01`, `${year}-12-31`);

export const prorateAnnualGoal = (
  annualGoal: number,
  year: number,
  start: string,
  end: string,
): number => {
  if (!Number.isFinite(annualGoal) || annualGoal < 0) return 0;
  const firstDayOfYear = `${year}-01-01`;
  const lastDayOfYear = `${year}-12-31`;
  const clampedStart = start < firstDayOfYear ? firstDayOfYear : start;
  const clampedEnd = end > lastDayOfYear ? lastDayOfYear : end;
  const yearWeight = getWeightedBusinessDaysInYear(year);
  if (!yearWeight || clampedStart > clampedEnd) return 0;
  return annualGoal * getWeightedBusinessDays(clampedStart, clampedEnd) / yearWeight;
};

