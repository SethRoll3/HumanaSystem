import { Consultation } from '../types';

export interface PriorLabExam {
  key: string;
  consultationId: string;
  consultationDate: number;
  name: string;
  resultCount: number;
}

export const getPriorLabExamsWithResults = (consultations: Consultation[], currentConsultationDate?: number): PriorLabExam[] =>
  consultations.flatMap(consultation => {
    if (!consultation.id || !['finished', 'delivered'].includes(consultation.status)) return [];
    const names = [...new Set((consultation.labResults || []).map(result => result.examName?.trim()).filter((name): name is string => Boolean(name)))];
    return names.map(name => {
      const results = (consultation.labResults || []).filter(result => result.examName?.trim() === name);
      const latestUpload = Math.max(...results.map(result => Number(result.uploadedAt) || 0));
      // Keep existing review marks valid; a result uploaded during this consultation
      // requires a new mark even when the same exam was reviewed earlier.
      const version = currentConsultationDate && latestUpload > currentConsultationDate
        ? `:result-${latestUpload}-${results.length}` : '';
      return {
        key: `${consultation.id}:${name}${version}`,
        consultationId: consultation.id!,
        consultationDate: Number(consultation.date) || 0,
        name,
        resultCount: results.length,
      };
    });
  });

export const getUnreadPriorLabExams = (consultations: Consultation[], reviewedKeys: string[], currentConsultationDate?: number): PriorLabExam[] => {
  const reviewed = new Set(reviewedKeys);
  return getPriorLabExamsWithResults(consultations, currentConsultationDate).filter(exam => !reviewed.has(exam.key));
};
