import { Consultation } from '../types';

export interface ClosedConsultationSummary {
  total: number;
  newConsultations: number;
  reConsultations: number;
}

export const getClosedConsultations = <T extends Pick<Consultation, 'status'>>(
  consultations: T[],
): T[] => consultations.filter(
  consultation => consultation.status === 'finished' || consultation.status === 'delivered',
);

export const summarizeClosedConsultations = (
  consultations: Consultation[],
): ClosedConsultationSummary => {
  const closed = getClosedConsultations(consultations);

  return {
    total: closed.length,
    newConsultations: closed.filter(consultation => consultation.consultationType === 'Nueva').length,
    reConsultations: closed.filter(consultation => consultation.consultationType === 'Reconsulta').length,
  };
};

export const countClosedTargetConsultations = (
  consultations: Consultation[],
  isTargetSpecialty: (specialty?: string) => boolean,
): number => getClosedConsultations(consultations)
  .filter(consultation => isTargetSpecialty(consultation.doctorSpecialty))
  .length;
