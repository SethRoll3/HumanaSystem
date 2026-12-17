import { describe, expect, it } from 'vitest';
import { buildPrescriptionPreviewData } from '../utils/prescriptionPreview';
import { Consultation, Patient, PrescriptionGroup, UserProfile } from '../types';

const patient = {
  id: 'patient-1',
  fullName: 'Ana Pérez',
  age: 42,
  gender: 'F',
} as Patient;

const doctor = {
  uid: 'doctor-1',
  email: 'doctor@example.com',
  role: 'doctor',
  name: 'Dra. Marta Ruiz',
  specialty: 'Neurología',
} as UserProfile;

const groups: PrescriptionGroup[] = [
  {
    id: 'group-1',
    title: 'Receta',
    items: [
      {
        medId: 'med-1',
        name: 'Paracetamol 500mg',
        quantity: 10,
        dosage: '1 tableta cada 12 horas',
        duration_days: 5,
        isExternal: false,
      },
    ],
    notes: 'Tomar después de comer',
  },
];

describe('buildPrescriptionPreviewData', () => {
  it('uses the current form values and builds the flat prescription', () => {
    const result = buildPrescriptionPreviewData({
      formValues: {
        prescriptionGroups: groups,
        prescriptionNotes: 'Cuidados generales',
        followUpDays: 7,
      },
      patient,
      doctor,
      currentConsultationId: 'consultation-1',
    });

    expect(result.consultation.prescriptionGroups).toBe(groups);
    expect(result.consultation.prescription).toHaveLength(1);
    expect(result.consultation.prescription?.[0].name).toBe('Paracetamol 500mg');
    expect(result.consultation.prescriptionNotes).toBe('Cuidados generales');
    expect(result.consultation.patientName).toBe('Ana Pérez');
    expect(result.consultation.doctorName).toBe('Dra. Marta Ruiz');
    expect(result.consultation.prescriptionNumber).toBeNull();
  });

  it('works without prescribed medicines', () => {
    const result = buildPrescriptionPreviewData({
      formValues: { prescriptionGroups: [] },
      patient,
      doctor,
      referenceDate: Date.UTC(2026, 10, 20),
    });

    expect(result.consultation.prescription).toEqual([]);
    expect(result.consultation.prescriptionGroups).toEqual([]);
    expect(result.consultation.date).toBe(Date.UTC(2026, 10, 20));
  });

  it('keeps the saved date, number, doctor and signature', () => {
    const saved = {
      id: 'consultation-1',
      date: Date.UTC(2026, 10, 1),
      status: 'finished',
      patientId: patient.id,
      doctorId: 'doctor-saved',
      doctorName: 'Dr. Guardado',
      doctorSpecialty: 'Epilepsia',
      prescriptionNumber: 'R-2026-001',
      signature: { type: 'manual', signerName: 'Dr. Guardado' },
    } as Partial<Consultation>;

    const result = buildPrescriptionPreviewData({
      formValues: { prescriptionGroups: groups },
      savedConsultation: saved,
      patient,
      doctor,
      currentConsultationId: 'consultation-1',
    });

    expect(result.consultation.date).toBe(Date.UTC(2026, 10, 1));
    expect(result.consultation.prescriptionNumber).toBe('R-2026-001');
    expect(result.consultation.doctorName).toBe('Dr. Guardado');
    expect(result.doctor.name).toBe('Dr. Guardado');
    expect(result.doctor.uid).toBe('doctor-saved');
    expect(result.consultation.signature?.signerName).toBe('Dr. Guardado');
  });

  it('overrides the saved prescription with what is currently in the form', () => {
    const saved = {
      id: 'consultation-1',
      date: Date.UTC(2026, 10, 1),
      status: 'in_progress',
      patientId: patient.id,
      prescription: [
        {
          medId: 'old-med',
          name: 'Medicamento anterior',
          quantity: 1,
          dosage: '',
          duration_days: '',
          isExternal: false,
        },
      ],
    } as Partial<Consultation>;

    const result = buildPrescriptionPreviewData({
      formValues: { prescriptionGroups: groups },
      savedConsultation: saved,
      patient,
      doctor,
    });

    expect(result.consultation.prescription).toHaveLength(1);
    expect(result.consultation.prescription?.[0].name).toBe('Paracetamol 500mg');
  });
});
