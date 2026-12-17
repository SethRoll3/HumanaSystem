import { describe, expect, it } from 'vitest';
import { Consultation } from '../types';
import { countClosedTargetConsultations, getClosedConsultations, summarizeClosedConsultations } from '../utils/consultationSummary';

const consultation = (status: Consultation['status'], consultationType?: Consultation['consultationType']): Consultation => ({
  status,
  consultationType,
  patientId: `patient-${status}-${consultationType || 'unknown'}`,
  date: 0,
});

describe('summarizeClosedConsultations', () => {
  it('provides the exact closed records for detailed report tables', () => {
    const closed = consultation('finished', 'Nueva');
    const active = consultation('in_progress', 'Reconsulta');

    expect(getClosedConsultations([closed, active])).toEqual([closed]);
  });

  it('counts only closed new and revisit consultations, leaving unfinished cases separate', () => {
    const result = summarizeClosedConsultations([
      consultation('finished', 'Nueva'),
      consultation('delivered', 'Reconsulta'),
      consultation('in_progress', 'Nueva'),
      consultation('waiting', 'Reconsulta'),
      consultation('abandoned', 'Nueva'),
    ]);

    expect(result).toEqual({ total: 2, newConsultations: 1, reConsultations: 1 });
  });

  it('includes closed consultations without a type in the total only', () => {
    const result = summarizeClosedConsultations([
      consultation('finished'),
      consultation('in_progress'),
    ]);

    expect(result).toEqual({ total: 1, newConsultations: 0, reConsultations: 0 });
  });

  it('counts new and revisit target-specialty consultations toward the target goal, but excludes unfinished cases', () => {
    const consultations = [
      { ...consultation('finished', 'Nueva'), doctorSpecialty: 'Parkinson' },
      { ...consultation('delivered', 'Reconsulta'), doctorSpecialty: 'Parkinson' },
      { ...consultation('in_progress', 'Nueva'), doctorSpecialty: 'Parkinson' },
      { ...consultation('finished', 'Nueva'), doctorSpecialty: 'Neurología General' },
    ];

    expect(countClosedTargetConsultations(consultations, specialty => specialty === 'Parkinson')).toBe(2);
  });
});
