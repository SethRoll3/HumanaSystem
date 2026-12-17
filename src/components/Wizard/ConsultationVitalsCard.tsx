import * as React from 'react';
import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, Droplets, HeartPulse, Lock, Scale, Thermometer, Wind } from 'lucide-react';
import { arrayUnion, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config.ts';
import { Appointment } from '../../types.ts';
import { hasCompleteNurseVitals, requiresNurseVitals } from '../../utils/nurseVitalsPolicy';

interface ConsultationVitalsCardProps {
  appointment: Appointment | null;
  consultationId: string | null;
  specialty?: string;
  enabled: boolean;
}

const VITALS_CONFIG = [
  { key: 'peso', label: 'Peso', unit: 'Lbs.', icon: Scale },
  { key: 'p_a', label: 'Presión arterial', unit: 'mmHg', icon: Activity },
  { key: 'fr', label: 'Frecuencia respiratoria', unit: 'xm', icon: Wind },
  { key: 'fc', label: 'Frecuencia cardíaca', unit: 'xm', icon: HeartPulse },
  { key: 'sat', label: 'Saturación de oxígeno', unit: '%', icon: Droplets },
  { key: 'temp', label: 'Temperatura', unit: '°C', icon: Thermometer },
] as const;

export const ConsultationVitalsCard: React.FC<ConsultationVitalsCardProps> = ({ appointment, consultationId, specialty, enabled }) => {
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setReviewed([]);
    setLoaded(false);
    if (!consultationId) return;
    return onSnapshot(doc(db, 'consultations', consultationId), snapshot => {
      setReviewed((snapshot.data()?.reviewedVitals as string[] | undefined) || []);
      setLoaded(true);
    }, error => {
      console.error('No se pudo cargar la revisión de signos vitales', error);
      setLoaded(true);
    });
  }, [consultationId]);

  const values = appointment?.nurseVitals?.values || {};
  const visible = VITALS_CONFIG.filter(vital => {
    const value = values[vital.key];
    return value !== undefined && value !== null && String(value).trim() !== '';
  });
  if (!requiresNurseVitals(specialty)) return null;
  const hasVitals = hasCompleteNurseVitals(values);
  const unreadCount = visible.filter(vital => !reviewed.includes(vital.key)).length;

  const markReviewed = async (key: string) => {
    setPending(key);
    try {
      await updateDoc(doc(db, 'consultations', consultationId), { reviewedVitals: arrayUnion(key) });
    } catch (error) {
      console.error('No se pudo confirmar el signo vital', error);
    } finally {
      setPending(null);
    }
  };

  return (
    <section aria-label="Signos vitales de esta consulta" className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-3">
      <button type="button" disabled={!enabled || !consultationId || !loaded || !hasVitals} onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-1 text-left text-sm font-bold text-amber-900 disabled:cursor-not-allowed">
        <span className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 shrink-0" /> Signos vitales {enabled ? (!hasVitals ? 'pendientes de enfermería' : unreadCount > 0 ? `· ${unreadCount} sin revisar` : '· revisados') : '· función temporalmente desactivada'}</span>
        {!enabled && <Lock className="h-4 w-4 shrink-0" />}
      </button>
      {expanded && enabled && hasVitals && <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visible.map(vital => {
          const Icon = vital.icon;
          return (
            <div key={vital.key} className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Icon className="w-5 h-5 text-amber-700 shrink-0" />
                <div><p className="text-sm font-semibold text-slate-700">{vital.label}</p><p className="font-bold text-slate-900">{values[vital.key]} {vital.unit}</p></div>
              </div>
              {!reviewed.includes(vital.key) && (
                <button type="button" disabled={pending === vital.key} onClick={() => markReviewed(vital.key)} aria-label={`Confirmar revisión de ${vital.label}`} className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 flex items-center gap-1">
                  <Check className="w-4 h-4" /> Revisado
                </button>
              )}
            </div>
          );
        })}
      </div>}
    </section>
  );
};
