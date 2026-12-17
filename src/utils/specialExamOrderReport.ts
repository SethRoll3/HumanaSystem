import { Consultation } from '../types';

export type SpecialExamCategory = 'resonance' | 'super-eeg' | 'eeg';

export interface SpecialExamOrderRow {
  key: string;
  consultationId: string;
  date: number;
  patientName: string;
  doctorId: string;
  doctorName: string;
  examName: string;
  category: SpecialExamCategory;
  status: 'in_progress' | 'finished' | 'delivered';
}

const normalize = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const classifySpecialExam = (examName?: string): SpecialExamCategory | null => {
  const name = normalize(examName || '');
  if (name.includes('resonancia')) return 'resonance';
  if (name.includes('supereeg') || (name.includes('super') && name.includes('electroencefalograma'))) return 'super-eeg';
  if (name.includes('eeg') || name.includes('electroencefalograma') || name.includes('videoencefalograma')) return 'eeg';
  return null;
};

export const getSpecialExamOrderRows = (consultations: Consultation[]): SpecialExamOrderRow[] =>
  consultations.flatMap(consultation => {
    if (!consultation.id || !['in_progress', 'finished', 'delivered'].includes(consultation.status)) return [];
    const orders = [...(consultation.resonanceOrders || []), ...(consultation.eegOrders || [])];
    return orders.flatMap((order, index) => {
      const examName = order.examName?.trim() || '';
      const category = classifySpecialExam(examName);
      if (!category || !order.probableDiagnosis?.trim()) return [];
      if (category !== 'resonance' && !('duration' in order && order.duration?.trim())) return [];
      return [{
        key: `${consultation.id}:${order.id || index}`,
        consultationId: consultation.id!,
        date: Number(consultation.date) || 0,
        patientName: consultation.patientName?.trim() || 'Paciente sin nombre',
        doctorId: consultation.doctorId || '',
        doctorName: consultation.doctorName?.trim() || 'Médico sin identificar',
        examName,
        category,
        status: consultation.status as SpecialExamOrderRow['status'],
      }];
    });
  }).sort((a, b) => b.date - a.date || a.key.localeCompare(b.key));
