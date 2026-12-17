import { Patient, ReportedMedication } from '../types';

/** El texto anterior se conserva hasta que un residente lo separe en medicamentos individuales. */
export const getReportedMedications = (patient: Pick<Patient, 'reportedMedications' | 'currentMedications'>): ReportedMedication[] => {
  if (Array.isArray(patient.reportedMedications)) return patient.reportedMedications;
  const legacy = (patient.currentMedications || '').trim();
  return legacy ? [{
    id: 'legacy-current-medications',
    name: legacy,
    dose: '',
    frequency: '',
    status: 'current',
    updatedAt: 0,
    updatedBy: 'Registro anterior',
  }] : [];
};

export const getCurrentReportedMedications = (patient: Pick<Patient, 'reportedMedications' | 'currentMedications'>): ReportedMedication[] =>
  getReportedMedications(patient).filter(item => item.status === 'current');

export const describeReportedMedication = (item: ReportedMedication): string =>
  [item.name.trim(), item.dose.trim(), item.frequency.trim()].filter(Boolean).join(' · ');
