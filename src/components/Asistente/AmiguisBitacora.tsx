import * as React from 'react';
import { useState, useEffect } from 'react';
import { ClipboardList, Check, Loader2, Pill } from 'lucide-react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase/config.ts';
import { Patient, Consultation } from '../../types.ts';
import { buildMedicationChecklist, getTreatmentStatusText, MedicationChecklistItem } from '../../utils/prescriptionTreatment.ts';

interface AmiguisBitacoraProps {
  patient: Patient;
}

export const AmiguisBitacora: React.FC<AmiguisBitacoraProps> = ({ patient }) => {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<MedicationChecklistItem[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  useEffect(() => {
    const load = async () => {
      if (!patient?.id) {
        setItems([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const q = query(
          collection(db, 'consultations'),
          where('patientId', '==', patient.id)
        );
        const snap = await getDocs(q);
        const consultations = snap.docs
          .map(d => ({ id: d.id, ...(d.data() as any) } as Consultation));
        setItems(buildMedicationChecklist(consultations));
      } catch (e) {
        console.error('Error loading bitácora:', e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [patient?.id]);

  const toggleItem = (key: string) => {
    setChecked(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const progress = items.length > 0 ? Math.round((checked.size / items.length) * 100) : 0;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="bg-indigo-50 px-5 py-3 border-b border-indigo-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-indigo-800">Bitácora — Recetas para Seguimiento</h3>
        </div>
        {items.length > 0 && (
          <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-2 py-1 rounded-full">
            {checked.size}/{items.length} revisados
          </span>
        )}
      </div>

      <div className="p-5">
        {loading ? (
          <div className="flex items-center gap-2 text-slate-400 py-4">
            <Loader2 className="w-4 h-4 animate-spin" />
            <p className="text-xs">Cargando recetas previas...</p>
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-500 italic py-4">
            No hay medicamentos recetados previamente para este paciente.
          </p>
        ) : (
          <>
            {/* Barra de progreso */}
            <div className="mb-4">
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="space-y-2">
              {items.map(item => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleItem(item.key)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all text-left ${
                    checked.has(item.key)
                      ? 'bg-indigo-50 border-indigo-200'
                      : 'bg-white border-slate-200 hover:border-indigo-200'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all ${
                      checked.has(item.key)
                        ? 'bg-indigo-600 border-indigo-600'
                        : 'border-slate-300'
                    }`}
                  >
                    {checked.has(item.key) && <Check className="w-3 h-3 text-white" />}
                  </div>
                  <Pill className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-bold ${checked.has(item.key) ? 'text-indigo-800' : 'text-slate-800'}`}>
                      {item.name}
                    </p>
                    {item.dosage && (
                      <p className="text-[10px] text-slate-500">{item.dosage}</p>
                    )}
                    {item.treatmentDecision && (
                      <p className={`mt-1 text-xs font-semibold ${item.treatmentDecision === 'maintained' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {getTreatmentStatusText(item)}
                      </p>
                    )}
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[10px] text-slate-400 font-semibold">
                      Cantidad: {item.totalPrescribed}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            <p className="text-[10px] text-slate-400 mt-4 italic">
              Marque los medicamentos revisados durante el seguimiento. Esta guía proviene de todas las recetas previas del paciente.
            </p>
          </>
        )}
      </div>
    </div>
  );
};
