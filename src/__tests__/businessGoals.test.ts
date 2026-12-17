import { describe, expect, it } from 'vitest';
import { getWeightedBusinessDays, getWeightedBusinessDaysInYear, prorateAnnualGoal, validateAnnualGoalValues } from '../utils/businessGoals';

describe('business-day goal proration', () => {
  it('counts weekdays as one, Saturdays as half, and Sundays as zero', () => {
    expect(getWeightedBusinessDays('2026-10-23', '2026-10-25')).toBe(1.5);
  });

  it('prorates an annual goal across weighted business days and clamps to the requested year', () => {
    const yearWeight = getWeightedBusinessDaysInYear(2026);
    expect(prorateAnnualGoal(1000, 2026, '2026-10-23', '2026-10-25')).toBeCloseTo(1500 / yearWeight);
    expect(prorateAnnualGoal(1000, 2026, '2027-01-01', '2027-01-31')).toBe(0);
  });
});

describe('annual business goal values', () => {
  const validGoals = {
    firstConsultations: 555,
    targetConsultations: 300,
    pharmacyUnits: 1000,
    pharmacyRevenue: 12500.5,
    pharmacyMarginPercent: 20,
    diagnosticUnits: 250,
    diagnosticRevenue: 8000.25,
    diagnosticMarginPercent: 15.5,
  };

  it('accepts consultation and unit goals as whole counts, with decimal monetary and margin values', () => {
    expect(validateAnnualGoalValues(validGoals)).toBeNull();
  });

  it('rejects fractional consultation and unit goals', () => {
    expect(validateAnnualGoalValues({ ...validGoals, firstConsultations: 555.5 })).toContain('números enteros');
    expect(validateAnnualGoalValues({ ...validGoals, diagnosticUnits: 250.5 })).toContain('números enteros');
  });

  it('keeps margin percentages within 0 to 100', () => {
    expect(validateAnnualGoalValues({ ...validGoals, pharmacyMarginPercent: 100.1 })).toContain('entre 0 y 100');
  });
});
