import { describe, expect, it } from 'vitest';
import { Consultation, StudyResult } from '../types';
import {
  getLegacyStudyFiles,
  getStudyOrderKey,
  getStudyResultForOrder,
  getStudyStatus,
} from '../utils/studyResults';

const consultation = (overrides: Partial<Consultation> = {}): Consultation => ({
  id: 'cons-1',
  status: 'finished',
  patientId: 'patient-1',
  date: 100,
  ...overrides,
} as Consultation);

const study = (overrides: Partial<StudyResult> = {}): StudyResult => ({
  id: 'study-1',
  studyType: 'eeg',
  orderId: 'eeg:order-1',
  examName: 'EEG',
  examDate: 100,
  examFiles: [{ name: 'eeg.pdf', url: 'https://example.test/eeg.pdf', mimeType: 'application/pdf', uploadedAt: 100, uploadedBy: 'Recepción' }],
  readingText: '',
  readingFiles: [],
  uploadedAt: 100,
  uploadedBy: 'Recepción',
  ...overrides,
});

describe('studyResults', () => {
  it('uses the order id when available and a stable fallback otherwise', () => {
    expect(getStudyOrderKey('eeg', { id: 'order-1', examName: 'EEG' }, 0)).toBe('eeg:order-1');
    expect(getStudyOrderKey('eeg', { examName: 'EEG' }, 0)).toBe('eeg:0:eeg');
  });

  it('finds the result by order id, even if the exam name was edited', () => {
    const order = { id: 'order-1', examName: 'Video-EEG' };
    const result = study({ examName: 'EEG' });
    expect(getStudyResultForOrder(consultation({ studyResults: [result] }), 'eeg', order, 0)).toBe(result);
  });

  it('requires exam and reading for an EEG to be complete', () => {
    expect(getStudyStatus(undefined, 'eeg')).toBe('pendiente');
    expect(getStudyStatus(study(), 'eeg')).toBe('parcial');
    expect(getStudyStatus(study({ readingText: 'Actividad epileptiforme focal' }), 'eeg')).toBe('completo');
    expect(getStudyStatus(study({ readingFiles: study().examFiles }), 'eeg')).toBe('completo');
  });

  it('considers a resonance complete with only the exam file', () => {
    expect(getStudyStatus(study({ studyType: 'resonancia', orderId: 'resonancia:r1' }), 'resonancia')).toBe('completo');
  });

  it('keeps legacy lab files matched by exam name', () => {
    const legacy = { examName: 'EEG', name: 'legacy.pdf', url: 'https://example.test/legacy.pdf', type: 'application/pdf', uploadedAt: 50, uploadedBy: 'Recepción' };
    expect(getLegacyStudyFiles(consultation({ labResults: [legacy] }), 'eeg', 'EEG')).toHaveLength(1);
  });
});
