import * as React from 'react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { EG_DURATIONS } from '../../constants';
import { EegOrder, ResonanceOrder } from '../../types';

type ExamKind = 'resonance' | 'eeg';
interface Props {
  kind: ExamKind;
  initialOrder: ResonanceOrder | EegOrder;
  editing: boolean;
  onClose: () => void;
  onSave: (order: ResonanceOrder | EegOrder) => Promise<boolean>;
}

const EEG_FLAGS: { key: keyof EegOrder; label: string }[] = [
  { key: 'cctcg', label: 'CCTCG' }, { key: 'cpc', label: 'CPC' },
  { key: 'cpcSecGeneralizadas', label: 'CPC sec. generalizadas' },
  { key: 'ausencias', label: 'Ausencias' }, { key: 'crisisMioclonicas', label: 'Crisis mioclónicas' },
  { key: 'crisisEstaticas', label: 'Crisis estáticas' },
  { key: 'spikeDetection64', label: 'Detección de puntas: 64 canales' },
  { key: 'spikeDetection128', label: 'Detección de puntas: 128 canales' },
  { key: 'p300', label: 'P300' },
];

export const SpecialExamOrderModal: React.FC<Props> = ({ kind, initialOrder, editing, onClose, onSave }) => {
  const [draft, setDraft] = useState<ResonanceOrder | EegOrder>({ ...initialOrder });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const setField = (key: string, value: string | boolean) => setDraft(previous => ({ ...previous, [key]: value }));
  const isEeg = kind === 'eeg';
  const eeg = draft as EegOrder;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.examName?.trim() || !draft.probableDiagnosis?.trim() || (isEeg && !eeg.duration?.trim())) {
      setError('Complete el tipo de estudio, el diagnóstico probable y, para EEG, la duración.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const saved = await onSave({ ...draft, examName: draft.examName.trim(), probableDiagnosis: draft.probableDiagnosis.trim() });
      if (saved) onClose();
      else setError('No se pudo guardar la orden. Intente de nuevo.');
    } finally { setSaving(false); }
  };

  const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200';
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`${editing ? 'Editar' : 'Nueva'} orden de ${isEeg ? 'EEG' : 'resonancia'}`} className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h3 className="text-xl font-bold text-slate-900">{editing ? 'Editar' : 'Nueva'} orden de {isEeg ? 'EEG / Super EEG' : 'resonancia'}</h3>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Cerrar formulario" className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-50"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={save} className="overflow-y-auto p-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">Tipo de estudio *
              <input value={draft.examName || ''} onChange={event => setField('examName', event.target.value)} list={`special-exams-${kind}`} className={fieldClass} required />
              <datalist id={`special-exams-${kind}`}>{(isEeg ? ['EEG', 'Super EEG', 'Video EEG'] : ['Resonancia Magnética', 'Resonancia Magnética Cerebral']).map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="text-sm font-semibold text-slate-700">Diagnóstico probable *
              <input value={draft.probableDiagnosis || ''} onChange={event => setField('probableDiagnosis', event.target.value)} className={fieldClass} required />
            </label>
          </div>
          {isEeg ? <>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">Duración del estudio *
                <select value={eeg.duration || ''} onChange={event => setField('duration', event.target.value)} className={fieldClass} required>
                  <option value="">Seleccione</option>{EG_DURATIONS.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="text-sm font-semibold text-slate-700">Medicado(a) con
                <input value={eeg.medicatedWith || ''} onChange={event => setField('medicatedWith', event.target.value)} className={fieldClass} />
              </label>
            </div>
            <fieldset className="rounded-xl border border-slate-200 p-4">
              <legend className="px-1 font-bold text-slate-800">Características del EEG</legend>
              <div className="grid gap-3 sm:grid-cols-2">{EEG_FLAGS.map(flag => <label key={flag.key} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={Boolean(eeg[flag.key])} onChange={event => setField(flag.key, event.target.checked)} />{flag.label}</label>)}</div>
            </fieldset>
            <label className="block text-sm font-semibold text-slate-700">Indicaciones especiales
              <textarea value={eeg.specialIndications || ''} onChange={event => setField('specialIndications', event.target.value)} rows={2} className={fieldClass} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">Horas de video monitoreo<input value={eeg.videoMonitoringHours || ''} onChange={event => setField('videoMonitoringHours', event.target.value)} className={fieldClass} /></label>
              <label className="text-sm font-semibold text-slate-700">Privación de sueño en video monitoreo<select value={eeg.videoMonitoringSleepDeprivation || 'No'} onChange={event => setField('videoMonitoringSleepDeprivation', event.target.value)} className={fieldClass}><option value="No">No</option><option value="Si">Sí</option></select></label>
              <label className="text-sm font-semibold text-slate-700">Horas de video monitoreo ictal<input value={eeg.ictalVideoHours || ''} onChange={event => setField('ictalVideoHours', event.target.value)} className={fieldClass} /></label>
              <label className="text-sm font-semibold text-slate-700">Privación de sueño ictal<select value={eeg.ictalSleepDeprivation || 'No'} onChange={event => setField('ictalSleepDeprivation', event.target.value)} className={fieldClass}><option value="No">No</option><option value="Si">Sí</option></select></label>
              <label className="text-sm font-semibold text-slate-700">Horas de detección de puntas<input value={eeg.spikeDetectionHours || ''} onChange={event => setField('spikeDetectionHours', event.target.value)} className={fieldClass} /></label>
            </div>
          </> : <>
            <label className="block text-sm font-semibold text-slate-700">Poner especial atención en
              <textarea value={(draft as ResonanceOrder).attentionNotes || ''} onChange={event => setField('attentionNotes', event.target.value)} rows={3} className={fieldClass} />
            </label>
            <label className="block text-sm font-semibold text-slate-700">Enviar resultados a
              <input value={(draft as ResonanceOrder).sendResultsTo || ''} onChange={event => setField('sendResultsTo', event.target.value)} className={fieldClass} />
            </label>
          </>}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700">Cancelar</button>
            <button type="submit" disabled={saving} className="rounded-lg bg-violet-700 px-5 py-2 font-bold text-white disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar orden'}</button>
          </div>
        </form>
      </div>
    </div>, document.body
  );
};
