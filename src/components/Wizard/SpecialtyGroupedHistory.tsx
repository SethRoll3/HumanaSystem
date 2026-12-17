
import * as React from 'react';
import { useState, useEffect, useMemo } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Stethoscope, ChevronDown, Calendar, FileText, ChevronRight } from 'lucide-react';
import { db } from '../../firebase/config.ts';
import { Patient, Consultation } from '../../types.ts';
import { motion, AnimatePresence } from 'framer-motion';

interface SpecialtyGroupedHistoryProps {
  patient: Patient;
}

const formatDateTimeGT = (ts: number) => {
  if (!ts) return 'N/A';
  return new Date(ts).toLocaleString('es-GT', {
    timeZone: 'America/Guatemala',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

export const SpecialtyGroupedHistory: React.FC<SpecialtyGroupedHistoryProps> = ({ patient }) => {
  const [history, setHistory] = useState<Consultation[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedSpecialties, setExpandedSpecialties] = useState<Set<string>>(new Set());

  useEffect(() => {
    const fetchHistory = async () => {
      if (!patient?.id) return;
      setLoading(true);
      try {
        const q = query(
          collection(db, 'consultations'),
          where('patientId', '==', patient.id)
        );
        const snapshot = await getDocs(q);
        const data = snapshot.docs
          .map(d => ({ id: d.id, ...(d.data() as any) } as Consultation))
          .filter(c => c.status === 'finished' || c.status === 'delivered')
          .sort((a, b) => (b.date || 0) - (a.date || 0));
        setHistory(data);
      } catch (e) {
        console.error('Error loading specialty history:', e);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, [patient?.id]);

  const groupedBySpecialty = useMemo(() => {
    const map = new Map<string, Consultation[]>();
    history.forEach(c => {
      const specialty = (c as any).doctorSpecialty || 'Sin especialidad';
      if (!map.has(specialty)) map.set(specialty, []);
      map.get(specialty)!.push(c);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [history]);

  const toggleSpecialty = (specialty: string) => {
    setExpandedSpecialties(prev => {
      const next = new Set(prev);
      if (next.has(specialty)) next.delete(specialty);
      else next.add(specialty);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <p className="text-sm text-slate-400 animate-pulse">Cargando historial por especialidad...</p>
      </div>
    );
  }

  if (groupedBySpecialty.length === 0) {
    return (
      <div className="text-center py-8">
        <Stethoscope className="w-10 h-10 text-slate-300 mx-auto mb-2" />
        <p className="text-sm text-slate-500 italic">No hay consultas previas registradas.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groupedBySpecialty.map(([specialty, consultations]) => {
        const isExpanded = expandedSpecialties.has(specialty);
        return (
          <div key={specialty} className="border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSpecialty(specialty)}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
            >
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-brand-600" />
                <span className="text-sm font-bold text-slate-800">{specialty}</span>
                <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-[10px] font-bold">
                  {consultations.length} consulta{consultations.length !== 1 ? 's' : ''}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
              />
            </button>
            <AnimatePresence>
              {isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  <div className="divide-y divide-slate-100">
                    {consultations.map((c) => (
                      <div key={c.id as string} className="px-4 py-3 hover:bg-slate-50/50 transition-colors">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                            <span className="text-xs font-bold text-slate-800">
                              {formatDateTimeGT(c.date)}
                            </span>
                            {c.doctorName && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="text-xs font-semibold text-slate-600 truncate">
                                  Dr. {c.doctorName}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {c.status === 'finished' ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                                Finalizada
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 text-blue-700 border border-blue-100">
                                Entregada
                              </span>
                            )}
                            {c.followUpRequired && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-100">
                                Seguimiento
                              </span>
                            )}
                          </div>
                        </div>
                        {c.diagnosis && (
                          <p className="text-[11px] text-slate-500 mt-1 truncate max-w-[400px]">
                            <span className="font-semibold text-slate-600">Dx:</span> {c.diagnosis}
                          </p>
                        )}
                        {c.prescription && c.prescription.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {c.prescription.slice(0, 3).map((p, i) => (
                              <span key={i} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-[9px] border border-slate-200">
                                {p.name}
                              </span>
                            ))}
                            {c.prescription.length > 3 && (
                              <span className="px-1.5 py-0.5 bg-slate-50 text-slate-400 rounded text-[9px]">
                                +{c.prescription.length - 3} más
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
};
