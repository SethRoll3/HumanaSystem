import { describe, expect, it } from 'vitest';
import { Consultation, PrescriptionItem } from '../types';
import { buildMedicationChecklist, findLatestPriorPrescription, getTreatmentStatusText } from '../utils/prescriptionTreatment';

const medication = (overrides: Partial<PrescriptionItem> = {}): PrescriptionItem => ({
  medId: 'med-1',
  name: 'Medicamento de prueba',
  quantity: 1,
  dosage: '1 cada 8 horas',
  duration_days: 30,
  isExternal: false,
  ...overrides,
});

const consultation = (overrides: Partial<Consultation> = {}): Consultation => ({
  id: 'consultation-1',
  status: 'finished',
  patientId: 'patient-1',
  date: 100,
  ...overrides,
});

describe('prescription treatment history', () => {
  it('selects the newest completed prior consultation that actually has a prescription', () => {
    const latest = consultation({
      id: 'latest-with-prescription',
      status: 'delivered',
      date: 200,
      prescription: [medication({ dosage: '2 cada 12 horas' })],
    });
    const records = [
      consultation({ id: 'current', date: 300, prescription: [medication()] }),
      consultation({ id: 'newer-empty', date: 250, prescription: [] }),
      latest,
      consultation({ id: 'older', date: 50, prescription: [medication({ dosage: '1 cada 24 horas' })] }),
    ];

    expect(findLatestPriorPrescription(records, 'current', 300)).toEqual({
      consultationId: latest.id,
      date: 200,
      items: latest.prescription,
    });
  });

  it('uses grouped prescriptions once and reports the latest dose decision in Amiguis', () => {
    const previous = medication({ quantity: 2, dosage: '1 cada 8 horas' });
    const adjusted = medication({
      quantity: 1,
      dosage: '2 cada 12 horas',
      treatmentDecision: 'dose_adjusted',
      previousDosage: previous.dosage,
    });
    const records = [
      consultation({ id: 'older', date: 100, prescription: [previous] }),
      consultation({
        id: 'newer',
        date: 200,
        prescription: [adjusted],
        prescriptionGroups: [{ id: 'group-1', title: 'Receta', items: [adjusted], notes: '' }],
      }),
    ];

    expect(buildMedicationChecklist(records)).toEqual([{
      key: 'medicamento de prueba',
      name: 'Medicamento de prueba',
      dosage: '2 cada 12 horas',
      quantity: 1,
      totalPrescribed: 3,
      lastDate: 200,
      treatmentDecision: 'dose_adjusted',
      previousDosage: '1 cada 8 horas',
    }]);
    expect(getTreatmentStatusText(buildMedicationChecklist(records)[0])).toBe('Dosis cambiada: 1 cada 8 horas → 2 cada 12 horas');
  });

  it('labels a maintained dose clearly for Amiguis', () => {
    const [item] = buildMedicationChecklist([consultation({
      date: 200,
      prescriptionGroups: [{
        id: 'group-1',
        title: 'Receta',
        items: [medication({ treatmentDecision: 'maintained', previousDosage: '1 cada 8 horas' })],
        notes: '',
      }],
    })]);
    expect(getTreatmentStatusText(item)).toBe('Mantiene su dosis actual: 1 cada 8 horas');
  });
});
