import { describe, expect, it } from 'vitest';
import { Consultation } from '../types';
import { classifySpecialExam, getSpecialExamOrderRows } from '../utils/specialExamOrderReport';

describe('informe de resonancias y EEG', () => {
  it('distingue Super EEG de los demás EEG aunque varíen espacios y acentos', () => {
    expect(classifySpecialExam('Súper EEG')).toBe('super-eeg');
    expect(classifySpecialExam('SUPER-EEG')).toBe('super-eeg');
    expect(classifySpecialExam('Video EEG')).toBe('eeg');
    expect(classifySpecialExam('Resonancia Magnética Cerebral')).toBe('resonance');
  });

  it('presenta una fila por orden y usa el médico que la indicó en la consulta', () => {
    const consultations = [{
      id: 'consulta-1', date: 100, status: 'finished', patientName: 'Paciente de prueba',
      doctorId: 'doctor-1', doctorName: 'Dr. Prueba',
      resonanceOrders: [
        { id: 'rm-1', examName: 'Resonancia Magnética', probableDiagnosis: 'Epilepsia' },
        { id: 'rm-2', examName: 'Resonancia Magnética', probableDiagnosis: 'Epilepsia' },
      ],
      eegOrders: [{ id: 'eeg-1', examName: 'Super EEG', probableDiagnosis: 'Epilepsia', duration: '1 hora' }],
    }] as Consultation[];
    const rows = getSpecialExamOrderRows(consultations);
    expect(rows).toHaveLength(3);
    expect(rows.filter(row => row.category === 'resonance')).toHaveLength(2);
    expect(rows.filter(row => row.category === 'super-eeg')).toHaveLength(1);
    expect(rows.every(row => row.doctorName === 'Dr. Prueba')).toBe(true);
    expect(new Set(rows.map(row => row.key)).size).toBe(3);
  });

  it('omite órdenes incompletas y consultas abandonadas', () => {
    const base = { id: 'c', date: 100, status: 'in_progress', patientName: 'P', doctorName: 'D',
      eegOrders: [{ examName: 'EEG', probableDiagnosis: '', duration: '1 hora' }] } as Consultation;
    expect(getSpecialExamOrderRows([base])).toEqual([]);
    expect(getSpecialExamOrderRows([{ ...base, status: 'abandoned', eegOrders: [{ examName: 'EEG', probableDiagnosis: 'Dx', duration: '1 hora' }] }])).toEqual([]);
  });
});
