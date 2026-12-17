import { describe, expect, it } from 'vitest';
import { goalTone, rateTone } from '../utils/reportIndicatorTone';

describe('semáforos de reportes', () => {
  it('usa verde al cumplir la meta, amarillo cerca y rojo lejos', () => {
    expect(goalTone(100, 100)).toBe('good');
    expect(goalTone(85, 100)).toBe('warning');
    expect(goalTone(50, 100)).toBe('bad');
  });

  it('no presenta como malo ni bueno un valor sin meta o sin datos', () => {
    expect(goalTone(0, null)).toBe('neutral');
    expect(rateTone(null, 95, 90)).toBe('neutral');
    expect(rateTone(Number.NaN, 95, 90)).toBe('neutral');
  });

  it('respeta los límites de calidad 95 y 90', () => {
    expect(rateTone(95, 95, 90)).toBe('good');
    expect(rateTone(90, 95, 90)).toBe('warning');
    expect(rateTone(89.9, 95, 90)).toBe('bad');
  });
});
