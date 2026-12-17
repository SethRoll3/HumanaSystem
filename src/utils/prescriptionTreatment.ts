import { Consultation, PrescriptionItem } from '../types';

export interface PreviousPrescription {
  consultationId: string;
  date: number;
  items: PrescriptionItem[];
}

export interface MedicationChecklistItem {
  key: string;
  name: string;
  dosage: string;
  quantity: number;
  totalPrescribed: number;
  lastDate: number;
  treatmentDecision?: 'maintained' | 'dose_adjusted';
  previousDosage?: string;
}

export const getTreatmentStatusText = (item: Pick<MedicationChecklistItem, 'treatmentDecision' | 'dosage' | 'previousDosage'>): string | null => {
  if (item.treatmentDecision === 'maintained') return `Mantiene su dosis actual: ${item.dosage || 'sin dosis registrada'}`;
  if (item.treatmentDecision === 'dose_adjusted') return `Dosis cambiada: ${item.previousDosage || 'sin dosis previa'} → ${item.dosage || 'sin dosis indicada'}`;
  return null;
};

export const toTimestampMillis = (value: any): number => {
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

export const getConsultationPrescriptionItems = (consultation: Consultation): PrescriptionItem[] => {
  const groupedItems = (consultation.prescriptionGroups || []).flatMap(group => group.items || []);
  return groupedItems.length > 0 ? groupedItems : consultation.prescription || [];
};

export const findLatestPriorPrescription = (
  consultations: Consultation[],
  currentConsultationId?: string,
  referenceDate?: any,
): PreviousPrescription | null => {
  const beforeDate = referenceDate === undefined ? undefined : toTimestampMillis(referenceDate);
  const latest = consultations
    .filter(item => item.id !== currentConsultationId && (item.status === 'finished' || item.status === 'delivered'))
    .map(consultation => ({ consultation, date: toTimestampMillis(consultation.date), items: getConsultationPrescriptionItems(consultation) }))
    .filter(item => beforeDate === undefined || item.date < beforeDate)
    .filter(item => item.items.length > 0)
    .sort((a, b) => b.date - a.date)[0];

  return latest ? {
    consultationId: latest.consultation.id || '',
    date: latest.date,
    items: latest.items,
  } : null;
};

export const buildMedicationChecklist = (consultations: Consultation[]): MedicationChecklistItem[] => {
  const map = new Map<string, MedicationChecklistItem>();
  const ordered = consultations
    .filter(consultation => consultation.status === 'finished' || consultation.status === 'delivered')
    .slice()
    .sort((a, b) => toTimestampMillis(b.date) - toTimestampMillis(a.date));

  ordered.forEach(consultation => {
    const consultationDate = toTimestampMillis(consultation.date);
    const seenInConsultation = new Set<string>();
    getConsultationPrescriptionItems(consultation).forEach(item => {
      if (!item?.name) return;
      const key = item.name.toLowerCase().trim();
      if (seenInConsultation.has(key)) return;
      seenInConsultation.add(key);
      const existing = map.get(key);
      if (existing) {
        existing.totalPrescribed += item.quantity || 1;
        if (consultationDate > existing.lastDate) {
          existing.lastDate = consultationDate;
          existing.dosage = item.dosage || '';
          existing.treatmentDecision = item.treatmentDecision;
          existing.previousDosage = item.previousDosage;
        }
      } else {
        map.set(key, {
          key,
          name: item.name,
          dosage: item.dosage || '',
          quantity: item.quantity || 1,
          totalPrescribed: item.quantity || 1,
          lastDate: consultationDate,
          treatmentDecision: item.treatmentDecision,
          previousDosage: item.previousDosage,
        });
      }
    });
  });

  return Array.from(map.values()).sort((a, b) => b.lastDate - a.lastDate);
};
