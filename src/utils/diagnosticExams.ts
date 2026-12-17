import { Consultation } from '../types';

const hasItems = (items?: unknown[] | null): boolean => Array.isArray(items) && items.length > 0;

/** Exámenes sueltos registrados directamente en la consulta. */
export const consultationHasLooseExams = (consultation: Consultation): boolean =>
  hasItems(consultation.exams);

/** Exámenes incluidos dentro de los grupos de referencia diagnóstica. */
export const consultationHasReferralExams = (consultation: Consultation): boolean =>
  (consultation.referralGroups || []).some(group => hasItems(group.exams));

/** Órdenes de resonancia o EEG. */
export const consultationHasImagingExams = (consultation: Consultation): boolean =>
  hasItems(consultation.resonanceOrders) || hasItems(consultation.eegOrders);

/**
 * Regla única de "tiene exámenes diagnósticos" para todos los reportes.
 * Cuenta exámenes sueltos, exámenes dentro de grupos de referencia,
 * órdenes de resonancia y órdenes de EEG.
 */
export const consultationHasDiagnosticExams = (consultation: Consultation): boolean =>
  consultationHasLooseExams(consultation) ||
  consultationHasReferralExams(consultation) ||
  consultationHasImagingExams(consultation);
