import {
  AmiguisLabRecord,
  AmiguisMedicationRecord,
  AmiguisSession,
  Appointment,
  Consultation,
  LaboratoryItem,
  Medicine,
  Patient,
  PrescriptionGroup,
  PrescriptionItem,
  UserProfile,
} from '../types';
import { buildLabPriceIndex, getLaboratoryPrice } from './labPricing';

const normalizeKey = (value?: string) =>
  (value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export const flattenPrescriptionItems = (
  prescription: PrescriptionItem[],
  prescriptionGroups?: PrescriptionGroup[],
): PrescriptionItem[] =>
  prescriptionGroups && prescriptionGroups.length > 0
    ? prescriptionGroups.flatMap(group => group.items || [])
    : prescription;

export const buildAmiguisMedicationRecords = ({
  prescription,
  prescriptionGroups,
  inventory,
  decisions,
}: {
  prescription: PrescriptionItem[];
  prescriptionGroups?: PrescriptionGroup[];
  inventory: Medicine[];
  decisions?: Record<string, { taken: boolean | null; notTakenReason?: string }>;
}): AmiguisMedicationRecord[] => {
  const stockIndex = new Map<string, Medicine>();
  inventory.forEach(med => {
    const key = normalizeKey(med.name);
    if (key) stockIndex.set(key, med);
  });

  return flattenPrescriptionItems(prescription, prescriptionGroups).map((item, index) => {
    const med = stockIndex.get(normalizeKey(item.name));
    const quantity = item.quantity || 1;
    const currentStock = med?.stock || 0;
    const isExternal = item.isExternal || med?.isExternal === true;
    const hasPrice = !!med && Number.isFinite(med.price) && med.price > 0;
    const price = hasPrice ? med!.price : null;
    const totalPrice = price === null ? null : price * quantity;

    let availability: AmiguisMedicationRecord['availability'] = 'available';
    if (isExternal) availability = 'external';
    else if (!med) availability = 'not_found';
    else if (currentStock <= 0) availability = 'out_of_stock';
    else if (currentStock < quantity) availability = 'low_stock';

    const key = `${index}:${item.medId || normalizeKey(item.name)}`;
    const decision = decisions?.[key];

    return {
      key,
      index,
      medId: item.medId,
      name: item.name,
      quantity,
      dosage: item.dosage,
      isExternal,
      currentStock,
      availability,
      price,
      totalPrice,
      requiresDecision: availability === 'available',
      taken: decision?.taken ?? null,
      notTakenReason: decision?.notTakenReason,
    };
  });
};

export const buildAmiguisLabRecords = (
  referralGroups: Consultation['referralGroups'],
  laboratories: LaboratoryItem[],
): AmiguisLabRecord[] => {
  const priceIndex = buildLabPriceIndex(laboratories);
  return (referralGroups || []).flatMap(group =>
    (group.exams || []).map(exam => ({
      name: exam,
      price: getLaboratoryPrice(exam, priceIndex),
    })),
  );
};

export const buildAmiguisReferralRecords = (
  specialtyReferrals: Consultation['specialtyReferrals'],
): Array<{ specialty: string; note?: string }> =>
  (specialtyReferrals || []).map(referral => ({
    specialty: referral.specialty,
    note: referral.note,
  }));

export const sumMedicationTotal = (medications: AmiguisMedicationRecord[]): number =>
  medications.reduce((sum, medication) => sum + (medication.totalPrice || 0), 0);

export const sumLabTotal = (labs: AmiguisLabRecord[]): number =>
  labs.reduce((sum, lab) => sum + (lab.price || 0), 0);

export const buildAmiguisSessionDraft = ({
  appointment,
  consultation,
  patient,
  assistant,
  medications,
  labs,
  referrals,
  loyaltyPlan,
}: {
  appointment: Appointment;
  consultation: Consultation;
  patient: Patient;
  assistant: UserProfile;
  medications: AmiguisMedicationRecord[];
  labs: AmiguisLabRecord[];
  referrals: Array<{ specialty: string; note?: string }>;
  loyaltyPlan?: 'si' | 'no' | 'sin_definir';
}): Omit<AmiguisSession, 'id'> => {
  const now = Date.now();
  return {
    appointmentId: appointment.id || '',
    consultationId: consultation.id || '',
    patientId: patient.id,
    patientName: patient.fullName,
    patientPreferredName: patient.preferredName,
    responsibleName: patient.responsibleName,
    responsiblePreferredName: patient.responsiblePreferredName,
    responsiblePhone: patient.responsiblePhone,
    loyaltyPlan: loyaltyPlan || patient.loyaltyPlan || 'sin_definir',
    assistantId: assistant.uid,
    assistantName: assistant.name,
    doctorId: consultation.doctorId,
    doctorName: consultation.doctorName,
    doctorSpecialty: consultation.doctorSpecialty,
    consultationDate: consultation.date,
    diagnosis: consultation.diagnosis,
    startedAt: now,
    updatedAt: now,
    status: 'in_progress',
    medications,
    labs,
    referrals,
    totals: {
      medication: sumMedicationTotal(medications),
      lab: sumLabTotal(labs),
    },
  };
};
