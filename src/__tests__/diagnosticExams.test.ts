import { describe, expect, it } from 'vitest';
import { Consultation, Medicine } from '../types';
import { consultationHasDiagnosticExams } from '../utils/diagnosticExams';
import { summarizeSpecialtyReports } from '../utils/reportSpecialtyMetrics';

const consultation = (overrides: Partial<Consultation> = {}): Consultation => ({
  patientId: 'patient-1',
  date: 0,
  status: 'finished',
  consultationType: 'Nueva',
  ...overrides,
});

describe('exámenes diagnósticos', () => {
  it('detecta exámenes sueltos, de grupos, resonancias y EEG', () => {
    expect(consultationHasDiagnosticExams(consultation())).toBe(false);
    expect(consultationHasDiagnosticExams(consultation({ exams: ['Hemograma'] }))).toBe(true);
    expect(consultationHasDiagnosticExams(consultation({
      referralGroups: [{ id: 'g1', pathology: 'Epilepsia', exams: ['EEG'] }],
    }))).toBe(true);
    expect(consultationHasDiagnosticExams(consultation({
      referralGroups: [{ id: 'g1', pathology: 'Epilepsia', exams: [] }],
    }))).toBe(false);
    expect(consultationHasDiagnosticExams(consultation({
      resonanceOrders: [{ probableDiagnosis: 'Lesión' }],
    }))).toBe(true);
    expect(consultationHasDiagnosticExams(consultation({
      eegOrders: [{ probableDiagnosis: 'Epilepsia' }],
    }))).toBe(true);
  });

  it('usa la misma regla en el resumen de especialidades', () => {
    const inventory: Medicine[] = [];
    const result = summarizeSpecialtyReports([
      consultation({ patientId: 'a', doctorSpecialty: 'Epilepsia', exams: ['Hemograma'] }),
      consultation({ patientId: 'b', doctorSpecialty: 'Epilepsia', resonanceOrders: [{ probableDiagnosis: 'Lesión' }] }),
      consultation({ patientId: 'c', doctorSpecialty: 'Epilepsia' }),
    ], inventory, specialty => specialty === 'Epilepsia');

    expect(result.target.total).toBe(3);
    expect(result.target.withExams).toBe(2);
    expect(result.target.examRate).toBeCloseTo(66.67, 1);
  });
});
