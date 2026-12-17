import { describe, expect, it } from 'vitest';
import { Consultation } from '../types';
import { getUnreadPriorLabExams } from '../utils/priorLabReview';

describe('lectura de resultados anteriores', () => {
  it('tracks uploaded results by prior consultation and exam without treating pending orders as unread', () => {
    const prior = { id: 'prior-1', status: 'finished', date: 100, exams: ['Pendiente', 'Hematología'], labResults: [{ examName: 'Hematología', name: 'a.pdf', url: 'https://example.test/a', type: 'application/pdf', uploadedAt: 100, uploadedBy: 'Recepción' }] } as Consultation;
    const other = { ...prior, id: 'prior-2', status: 'delivered' } as Consultation;
    expect(getUnreadPriorLabExams([prior, other], ['prior-1:Hematología']).map(exam => exam.key)).toEqual(['prior-2:Hematología']);
    expect(getUnreadPriorLabExams([prior], []).map(exam => exam.key)).toEqual(['prior-1:Hematología']);
  });

  it('asks for a fresh review if another result arrives during the active consultation', () => {
    const base = { id: 'prior', status: 'finished', date: 100, labResults: [{ examName: 'Hematología', name: 'a.pdf', url: 'https://example.test/a', type: 'application/pdf', uploadedAt: 150, uploadedBy: 'Recepción' }] } as Consultation;
    expect(getUnreadPriorLabExams([base], ['prior:Hematología'], 200)).toEqual([]);
    const updated = { ...base, labResults: [...base.labResults!, { examName: 'Hematología', name: 'b.pdf', url: 'https://example.test/b', type: 'application/pdf', uploadedAt: 250, uploadedBy: 'Recepción' }] } as Consultation;
    expect(getUnreadPriorLabExams([updated], ['prior:Hematología'], 200).map(exam => exam.key)).toEqual(['prior:Hematología:result-250-2']);
  });
});
