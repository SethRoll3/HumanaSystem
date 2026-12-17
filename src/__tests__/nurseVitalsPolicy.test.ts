import { describe, expect, it } from 'vitest';
import { ENABLE_NURSE_RESIDENT_FLOW, hasCompleteNurseVitals, requiresNurseVitals, shouldRouteToNurse } from '../utils/nurseVitalsPolicy';

describe('ruta de signos vitales', () => {
  it('requires vitals for new visits and revisits in every specialty except psychology and nutrition', () => {
    expect(requiresNurseVitals('Epilepsia de adultos')).toBe(true);
    expect(requiresNurseVitals('Neurocirugía General')).toBe(true);
    expect(requiresNurseVitals('Psicología infantil')).toBe(false);
    expect(requiresNurseVitals('NUTRICIÓN')).toBe(false);
    expect(requiresNurseVitals('Evaluación nutricional')).toBe(false);
    expect(requiresNurseVitals('')).toBe(true);
  });

  it('activates the nurse vital signs flow', () => {
    expect(ENABLE_NURSE_RESIDENT_FLOW).toBe(true);
    expect(shouldRouteToNurse('Epilepsia')).toBe(true);
    expect(shouldRouteToNurse('Psicología')).toBe(false);
  });

  it('requires all six vital measurements before a medical visit', () => {
    const values = { peso: '110', p_a: '120/80', fr: '18', fc: '72', sat: '98', temp: '36.5' };
    expect(hasCompleteNurseVitals(values)).toBe(true);
    expect(hasCompleteNurseVitals({ ...values, temp: '' })).toBe(false);
  });
});
