import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pill, Plus, RotateCcw, X } from 'lucide-react';
import { doc, runTransaction } from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '../../firebase/config';
import { Patient, ReportedMedication, UserProfile } from '../../types';
import { getReportedMedications } from '../../utils/reportedMedications';
import { logAuditAction } from '../../services/auditService';

interface ResidentMedicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: Patient;
  currentUser: UserProfile;
  onSaved?: (updated: Patient) => void;
}

export const ResidentMedicationModal: React.FC<ResidentMedicationModalProps> = ({ isOpen, onClose, patient, currentUser, onSaved }) => {
  const [items, setItems] = useState<ReportedMedication[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setItems(getReportedMedications(patient).map(item => ({ ...item })));
  }, [isOpen, patient]);

  if (!isOpen) return null;

  const edit = (id: string, field: 'name' | 'dose' | 'frequency', value: string) =>
    setItems(previous => previous.map(item => item.id === id ? { ...item, [field]: value } : item));

  const toggleStatus = (id: string) => setItems(previous => previous.map(item => {
    if (item.id !== id) return item;
    return item.status === 'current'
      ? { ...item, status: 'completed', completedAt: Date.now() }
      : { ...item, status: 'current', completedAt: undefined };
  }));

  const save = async () => {
    if (!patient.id) return;
    if (items.some(item => !item.name.trim())) {
      toast.error('Indique el nombre de cada medicamento o quite la fila vacía.');
      return;
    }
    if (items.some(item => item.status === 'current' && (!item.dose.trim() || !item.frequency.trim()))) {
      toast.error('Complete dosis y frecuencia de cada medicamento actual. Si no se conocen, escriba “No indicado”.');
      return;
    }

    setSaving(true);
    try {
      const baseline = JSON.stringify({
        reportedMedications: patient.reportedMedications ?? null,
        currentMedications: patient.currentMedications ?? '',
      });
      const now = Date.now();
      const clean = items.map(item => ({
        id: item.id,
        name: item.name.trim(),
        dose: item.dose.trim(),
        frequency: item.frequency.trim(),
        status: item.status,
        updatedAt: now,
        updatedBy: currentUser.name,
        ...(item.status === 'completed' && item.completedAt ? { completedAt: item.completedAt } : {}),
      }));

      await runTransaction(db, async transaction => {
        const patientRef = doc(db, 'patients', patient.id);
        const snapshot = await transaction.get(patientRef);
        if (!snapshot.exists()) throw new Error('El paciente ya no existe.');
        const data = snapshot.data();
        const latest = JSON.stringify({
          reportedMedications: data.reportedMedications ?? null,
          currentMedications: data.currentMedications ?? '',
        });
        if (latest !== baseline) throw new Error('La lista de medicamentos cambió en otra pantalla. Cierre y vuelva a abrir para cargarla.');
        transaction.update(patientRef, { reportedMedications: clean, reportedMedicationsUpdatedAt: now });
      });

      try {
        await logAuditAction(currentUser.email || currentUser.name, 'ACTUALIZAR_MEDICAMENTOS_REFERIDOS',
          `Paciente ${patient.id}: ${clean.filter(item => item.status === 'current').length} actuales, ${clean.filter(item => item.status === 'completed').length} finalizados.`);
      } catch (auditError) {
        console.error('No se pudo registrar la auditoría de medicamentos', auditError);
      }
      toast.success('Medicamentos del paciente guardados.');
      onSaved?.({ ...patient, reportedMedications: clean });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudieron guardar los medicamentos.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-label="Medicamentos referidos por el paciente" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 bg-slate-900 px-6 py-5 text-white">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold"><Pill className="h-5 w-5" /> Medicamentos referidos por el paciente</h2>
            <p className="mt-1 text-sm text-slate-200">{patient.fullName} · Registro independiente de la ficha clínica</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-lg p-1 hover:bg-slate-700"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 overflow-y-auto bg-slate-50 p-5">
          <p className="text-sm text-slate-600">Registre cada medicamento por separado con la dosis y la frecuencia que refiere el paciente. Marque «Ya no lo toma» cuando haya terminado ese tratamiento; podrá reactivarlo si fue un error.</p>
          {patient.reportedMedications === undefined && patient.currentMedications?.trim() && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">El registro anterior era texto libre. Si contiene varios medicamentos, sepárelos en filas antes de guardar.</p>
          )}
          {items.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No hay medicamentos registrados. Puede guardar la lista vacía si el paciente no refiere tomar ninguno.</p>}
          {items.map((item, index) => (
            <div key={item.id} className={`rounded-xl border p-4 ${item.status === 'completed' ? 'border-slate-200 bg-slate-100' : 'border-sky-200 bg-white'}`}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-sm font-bold text-slate-800">Medicamento {index + 1} · {item.status === 'current' ? 'Lo toma actualmente' : 'Ya no lo toma'}</span>
                <button type="button" onClick={() => setItems(previous => previous.filter(entry => entry.id !== item.id))} aria-label={`Quitar medicamento ${index + 1}`} className="rounded-lg p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"><X className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="text-sm font-semibold text-slate-700">Nombre
                  <input value={item.name} onChange={event => edit(item.id, 'name', event.target.value)} maxLength={500} placeholder="Nombre del medicamento" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-base text-slate-900" />
                </label>
                <label className="text-sm font-semibold text-slate-700">Dosis
                  <input value={item.dose} onChange={event => edit(item.id, 'dose', event.target.value)} maxLength={160} placeholder="Ej.: 500 mg, una tableta" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-base text-slate-900" />
                </label>
                <label className="text-sm font-semibold text-slate-700">Frecuencia
                  <input value={item.frequency} onChange={event => edit(item.id, 'frequency', event.target.value)} maxLength={160} placeholder="Ej.: cada 12 horas" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-base text-slate-900" />
                </label>
              </div>
              <button type="button" onClick={() => toggleStatus(item.id)} className={`mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold ${item.status === 'current' ? 'bg-amber-50 text-amber-900 hover:bg-amber-100' : 'bg-sky-50 text-sky-900 hover:bg-sky-100'}`}>
                {item.status === 'current' ? <Check className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                {item.status === 'current' ? 'Ya no lo toma' : 'Volver a marcar como actual'}
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setItems(previous => [...previous, { id: crypto.randomUUID(), name: '', dose: '', frequency: '', status: 'current', updatedAt: 0, updatedBy: currentUser.name }])} className="inline-flex items-center gap-2 rounded-xl border border-sky-300 bg-white px-4 py-2 text-sm font-bold text-sky-800 hover:bg-sky-50"><Plus className="h-4 w-4" /> Agregar medicamento</button>
        </div>
        <div className="flex justify-end gap-3 border-t bg-white px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancelar</button>
          <button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-5 py-2 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar medicamentos</button>
        </div>
      </div>
    </div>
  );
};
