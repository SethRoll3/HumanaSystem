import { EegOrder, ResonanceOrder } from '../types';
import { EG_DURATIONS } from '../constants';

export const createResonanceOrder = (examName = 'Resonancia Magnética', source: 'manual' | 'profile' = 'manual'): ResonanceOrder => ({
  id: crypto.randomUUID(), source, examName, probableDiagnosis: '', attentionNotes: '', sendResultsTo: 'Oficinas Zona 10'
});

export const createEegOrder = (examName = 'EEG', source: 'manual' | 'profile' = 'manual'): EegOrder => ({
  id: crypto.randomUUID(), source, examName, probableDiagnosis: '', duration: EG_DURATIONS[1],
  cctcg: false, cpc: false, cpcSecGeneralizadas: false, ausencias: false,
  crisisMioclonicas: false, crisisEstaticas: false, specialIndications: '', medicatedWith: '',
  videoMonitoringHours: '', videoMonitoringSleepDeprivation: 'No', ictalVideoHours: '',
  ictalSleepDeprivation: 'No', spikeDetection64: false, spikeDetection128: false,
  spikeDetectionHours: '', p300: false
});

export const reconcileProfileOrders = <T extends { examName?: string; source?: 'manual' | 'profile' }>(
  current: T[], selectedExamNames: string[], create: (examName: string) => T
): T[] => {
  const kept = current.filter(order => order.source === 'manual' || selectedExamNames.includes(order.examName || ''));
  const missing = selectedExamNames.filter(name => !kept.some(order => order.examName === name));
  return [...kept, ...missing.map(create)];
};
