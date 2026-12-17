import { Consultation, EegOrder, LabResultFile, ResonanceOrder, StudyResult } from '../types';

export type StudyType = 'resonancia' | 'eeg';
export type StudyStatus = 'pendiente' | 'parcial' | 'completo';

const normalize = (value?: string | null) =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * Stable key for a resonance/EEG order. New orders carry an id; legacy orders
 * fall back to their index + normalized exam name.
 */
export const getStudyOrderKey = (
  type: StudyType,
  order: ResonanceOrder | EegOrder,
  index: number
): string => order.id ? `${type}:${order.id}` : `${type}:${index}:${normalize(order.examName)}`;

export const getStudyResultForOrder = (
  consultation: Consultation,
  type: StudyType,
  order: ResonanceOrder | EegOrder,
  index: number
): StudyResult | undefined => {
  const key = getStudyOrderKey(type, order, index);
  const orderName = normalize(order.examName);
  return (consultation.studyResults || []).find(result => {
    if (result.studyType !== type) return false;
    if (result.orderId && result.orderId === key) return true;
    if (order.id && result.orderId === `${type}:${order.id}`) return true;
    if (!result.orderId && orderName && normalize(result.examName) === orderName) return true;
    return false;
  });
};

export const getStudyStatus = (result: StudyResult | undefined, type: StudyType): StudyStatus => {
  if (!result || !result.examFiles?.length) return 'pendiente';
  if (type === 'eeg' && !result.readingText?.trim() && !result.readingFiles?.length) return 'parcial';
  return 'completo';
};

export const getStudyReviewKey = (consultationId: string | undefined, resultId: string): string =>
  `${consultationId || ''}:${resultId}`;

export const isStudyReviewed = (
  consultation: Consultation,
  resultId: string
): boolean => (consultation.reviewedStudyResults || []).includes(getStudyReviewKey(consultation.id, resultId));

/** Legacy files uploaded before studyResults existed, matched by exam name. */
export const getLegacyStudyFiles = (
  consultation: Consultation,
  type: StudyType,
  examName?: string
): LabResultFile[] => {
  const target = normalize(examName);
  return (consultation.labResults || []).filter(result => {
    if (result.examType === type) return true;
    if (result.examType) return false;
    return !!target && normalize(result.examName) === target;
  });
};

export const getStudyOrders = (consultation: Consultation): Array<{
  type: StudyType;
  order: ResonanceOrder | EegOrder;
  index: number;
}> => [
  ...(consultation.resonanceOrders || []).map((order, index) => ({ type: 'resonancia' as const, order, index })),
  ...(consultation.eegOrders || []).map((order, index) => ({ type: 'eeg' as const, order, index })),
];

export const studyTypeLabel = (type: StudyType): string =>
  type === 'resonancia' ? 'Resonancia' : 'EEG';

export const studyStatusLabel = (status: StudyStatus): string =>
  status === 'completo' ? 'Completo' : status === 'parcial' ? 'Lectura pendiente' : 'Pendiente';
