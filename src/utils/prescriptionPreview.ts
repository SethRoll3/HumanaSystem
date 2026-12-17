import { Consultation, Patient, PrescriptionGroup, UserProfile } from '../types';

export interface PrescriptionPreviewFormValues {
  prescriptionGroups?: PrescriptionGroup[];
  prescriptionNotes?: string;
  followUpDays?: number;
  followUpEstimatedDate?: number;
  followUpRequired?: boolean;
  signature?: Consultation['signature'];
}

export interface BuildPrescriptionPreviewInput {
  formValues: PrescriptionPreviewFormValues;
  savedConsultation?: Partial<Consultation> | null;
  patient: Patient;
  doctor: UserProfile;
  currentConsultationId?: string;
  referenceDate?: number;
  consultationType?: 'Nueva' | 'Reconsulta';
}

export interface PrescriptionPreviewData {
  consultation: Consultation;
  doctor: UserProfile;
}

/**
 * Builds the data used by the prescription preview.
 * Current form values win over the saved consultation so the preview reflects
 * unsaved changes, while the saved record supplies date, number, signature and
 * the original doctor.
 */
export function buildPrescriptionPreviewData({
  formValues,
  savedConsultation,
  patient,
  doctor,
  currentConsultationId,
  referenceDate,
  consultationType,
}: BuildPrescriptionPreviewInput): PrescriptionPreviewData {
  const saved = savedConsultation || {};
  const groups = formValues.prescriptionGroups || [];
  const prescription = groups.flatMap(group => group.items || []);

  const previewDoctor: UserProfile = {
    ...doctor,
    uid: saved.doctorId || doctor.uid,
    name: saved.doctorName || doctor.name,
    specialty: saved.doctorSpecialty || doctor.specialty,
  };

  const consultation = {
    ...(saved as Consultation),
    id: currentConsultationId || saved.id,
    date: saved.date || referenceDate || Date.now(),
    patientId: patient.id,
    patientName: patient.fullName,
    doctorId: previewDoctor.uid,
    doctorName: previewDoctor.name,
    doctorSpecialty: saved.doctorSpecialty || previewDoctor.specialty,
    consultationType: consultationType || saved.consultationType || 'Nueva',
    prescriptionNumber: saved.prescriptionNumber || null,
    prescriptionGroups: groups,
    prescription,
    prescriptionNotes: formValues.prescriptionNotes || '',
    followUpDays: formValues.followUpDays,
    followUpEstimatedDate: formValues.followUpEstimatedDate,
    followUpRequired: formValues.followUpRequired,
    signature: formValues.signature || saved.signature || null,
    status: saved.status || 'in_progress',
  } as Consultation;

  return { consultation, doctor: previewDoctor };
}
