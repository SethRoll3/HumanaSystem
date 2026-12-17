import { Consultation, Medicine } from '../types';
import { calculatePharmacyFillRate } from './pharmacyFillRate';
import { getClosedConsultations } from './consultationSummary';
import { consultationHasDiagnosticExams } from './diagnosticExams';

export interface SpecialtyReportMetrics {
  total: number;
  withPrescription: number;
  prescriptionRate: number;
  fillablePrescriptions: number;
  fillableRate: number;
  withExams: number;
  examRate: number;
  withReferrals: number;
  referralRate: number;
  recipients: Array<{ specialty: string; count: number }>;
}

const rate = (count: number, total: number) => total > 0 ? count / total * 100 : 0;

const summarizeGroup = (consultations: Consultation[], inventory: Medicine[]): SpecialtyReportMetrics => {
  const fillRate = calculatePharmacyFillRate(consultations, inventory);
  const withExams = consultations.filter(consultationHasDiagnosticExams).length;
  const withReferrals = consultations.filter(c => !!c.specialtyReferrals?.length).length;
  const recipientCounts = new Map<string, number>();
  consultations.forEach(c => (c.specialtyReferrals || []).forEach(referral => {
    recipientCounts.set(referral.specialty, (recipientCounts.get(referral.specialty) || 0) + 1);
  }));

  return {
    total: consultations.length,
    withPrescription: fillRate.totalRecipes,
    prescriptionRate: rate(fillRate.totalRecipes, consultations.length),
    fillablePrescriptions: fillRate.buckets['100%'],
    fillableRate: rate(fillRate.buckets['100%'], fillRate.totalRecipes),
    withExams,
    examRate: rate(withExams, consultations.length),
    withReferrals,
    referralRate: rate(withReferrals, consultations.length),
    recipients: Array.from(recipientCounts, ([specialty, count]) => ({ specialty, count }))
      .sort((a, b) => b.count - a.count || a.specialty.localeCompare(b.specialty, 'es')),
  };
};

/** Todas las especialidades que no son objetivo se agrupan en la vista general. */
export const summarizeSpecialtyReports = (
  consultations: Consultation[],
  inventory: Medicine[],
  isTargetSpecialty: (specialty?: string) => boolean,
) => {
  const closed = getClosedConsultations(consultations);
  const target = closed.filter(c => isTargetSpecialty(c.doctorSpecialty));
  const general = closed.filter(c => !isTargetSpecialty(c.doctorSpecialty));
  return {
    all: summarizeGroup(closed, inventory),
    target: summarizeGroup(target, inventory),
    general: summarizeGroup(general, inventory),
  };
};
