import { describe, expect, it } from 'vitest';
import { Consultation, Medicine } from '../types';
import { summarizeSpecialtyReports } from '../utils/reportSpecialtyMetrics';

const consultation = (specialty: string, status: Consultation['status'], medicine?: string): Consultation => ({
  patientId: `${specialty}-${status}-${medicine || 'empty'}`,
  date: 0,
  doctorSpecialty: specialty,
  status,
  prescription: medicine ? [{ medId: medicine, name: medicine, quantity: 1, dosage: 'Una tableta', duration_days: 1, isExternal: false }] : [],
});

describe('resumen de especialidades', () => {
  it('groups every non-target specialty together and measures fillability only among prescriptions', () => {
    const consultations = [
      consultation('Epilepsia', 'finished', 'Medicamento A'),
      consultation('Parkinson', 'delivered'),
      consultation('Neurología General', 'finished', 'Medicamento B'),
      consultation('Neurocirugía', 'finished', 'Medicamento A'),
      consultation('Nutrición', 'finished'),
      consultation('Dolor', 'in_progress', 'Medicamento A'),
    ];
    const inventory = [
      { name: 'Medicamento A', stock: 10, isExternal: false },
      { name: 'Medicamento B', stock: 0, isExternal: false },
    ] as Medicine[];

    const result = summarizeSpecialtyReports(consultations, inventory, specialty =>
      ['Epilepsia', 'Parkinson', 'Dolor'].includes(specialty || ''),
    );

    expect(result.all.total).toBe(5);
    expect(result.target.total).toBe(2);
    expect(result.general.total).toBe(3);
    expect(result.general.withPrescription).toBe(2);
    expect(result.general.prescriptionRate).toBeCloseTo(66.67, 1);
    expect(result.general.fillablePrescriptions).toBe(1);
    expect(result.general.fillableRate).toBe(50);
    expect(result.target.fillableRate).toBe(100);
  });
});
