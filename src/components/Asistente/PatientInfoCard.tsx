import * as React from 'react';
import { useEffect, useState } from 'react';
import { User, Phone, Mail, MapPin, Users, Pencil, Check, X, Loader2 } from 'lucide-react';
import { Patient } from '../../types.ts';

interface PatientInfoCardProps {
  patient: Patient;
  onLoyaltyChange?: (value: 'si' | 'no' | 'sin_definir') => void;
  onNamesChange?: (values: { preferredName: string; responsiblePreferredName: string }) => Promise<void> | void;
}

export const PatientInfoCard: React.FC<PatientInfoCardProps> = ({ patient, onLoyaltyChange, onNamesChange }) => {
  const [editingNames, setEditingNames] = useState(false);
  const [preferredName, setPreferredName] = useState(patient.preferredName || '');
  const [responsiblePreferredName, setResponsiblePreferredName] = useState(patient.responsiblePreferredName || '');
  const [savingNames, setSavingNames] = useState(false);

  useEffect(() => {
    setPreferredName(patient.preferredName || '');
    setResponsiblePreferredName(patient.responsiblePreferredName || '');
  }, [patient.id, patient.preferredName, patient.responsiblePreferredName]);

  const calculateAge = (birthDate?: string): number | null => {
    if (!birthDate) return null;
    const birth = new Date(birthDate);
    if (isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age;
  };

  const age = calculateAge(patient.birthDate);

  const handleSaveNames = async () => {
    if (!onNamesChange) return;
    setSavingNames(true);
    try {
      await onNamesChange({
        preferredName: preferredName.trim(),
        responsiblePreferredName: responsiblePreferredName.trim(),
      });
      setEditingNames(false);
    } catch {
      // El mensaje de error lo muestra el contenedor.
    } finally {
      setSavingNames(false);
    }
  };

  const cancelEditing = () => {
    setPreferredName(patient.preferredName || '');
    setResponsiblePreferredName(patient.responsiblePreferredName || '');
    setEditingNames(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="bg-green-50 px-5 py-3 border-b border-green-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-green-600" />
          <h3 className="text-sm font-bold text-green-800">Datos del Paciente</h3>
        </div>
        {onNamesChange && !editingNames && (
          <button
            type="button"
            onClick={() => setEditingNames(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-green-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-green-700 hover:bg-green-100 transition-colors"
          >
            <Pencil className="w-3 h-3" /> Editar nombres
          </button>
        )}
      </div>
      <div className="p-5 space-y-3">
        {editingNames && (
          <div className="rounded-xl border border-green-200 bg-green-50/60 p-3 space-y-3">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1 block">
                Nombre usual del paciente
              </label>
              <input
                value={preferredName}
                onChange={event => setPreferredName(event.target.value)}
                placeholder="Cómo le gusta que le llamen"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-green-300"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1 block">
                Nombre usual del cuidador
              </label>
              <input
                value={responsiblePreferredName}
                onChange={event => setResponsiblePreferredName(event.target.value)}
                placeholder="Cómo le gusta que le llamen al cuidador"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-green-300"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={cancelEditing}
                disabled={savingNames}
                className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" /> Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveNames}
                disabled={savingNames}
                className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-2 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-50"
              >
                {savingNames ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Guardar nombres
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Nombre</p>
            <p className="text-sm font-semibold text-slate-800">{patient.fullName}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Nombre usual del paciente</p>
            <p className={`text-sm font-semibold ${patient.preferredName ? 'text-slate-800' : 'text-slate-400 italic'}`}>
              {patient.preferredName || 'Sin registrar'}
            </p>
          </div>
          {age !== null && (
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase">Edad</p>
              <p className="text-sm font-semibold text-slate-800">{age} años</p>
            </div>
          )}
          {patient.phone && (
            <div className="flex items-center gap-1.5">
              <Phone className="w-3 h-3 text-slate-400" />
              <p className="text-sm text-slate-700">{patient.phone}</p>
            </div>
          )}
          {patient.email && (
            <div className="flex items-center gap-1.5">
              <Mail className="w-3 h-3 text-slate-400" />
              <p className="text-sm text-slate-700">{patient.email}</p>
            </div>
          )}
        </div>
        {patient.address && (
          <div className="flex items-start gap-1.5 pt-2 border-t border-slate-100">
            <MapPin className="w-3 h-3 text-slate-400 mt-0.5" />
            <p className="text-xs text-slate-600">
              {[patient.address.municipality, patient.address.department, patient.address.country].filter(Boolean).join(', ')}
            </p>
          </div>
        )}

        {(patient.responsibleName || patient.responsiblePreferredName || editingNames) && (
          <div className="flex items-start gap-1.5 pt-2 border-t border-slate-100">
            <Users className="w-3 h-3 text-slate-400 mt-0.5" />
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase">Cuidador / Responsable</p>
              <p className={`text-sm ${patient.responsibleName && patient.responsibleName !== 'No hay' ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                {patient.responsibleName && patient.responsibleName !== 'No hay' ? patient.responsibleName : 'Sin registrar'}
              </p>
              <p className={`text-xs mt-0.5 ${patient.responsiblePreferredName ? 'text-slate-600 font-semibold' : 'text-slate-400 italic'}`}>
                Nombre usual: {patient.responsiblePreferredName || 'Sin registrar'}
              </p>
              {patient.responsiblePhone && patient.responsiblePhone !== 'No hay' && (
                <p className="text-xs text-slate-500">{patient.responsiblePhone}</p>
              )}
            </div>
          </div>
        )}

        {/* PLAN DE FIDELIDAD — siempre editable por la asistente */}
        <div className="pt-2 border-t border-slate-100">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5 block">
            Plan de Fidelidad
          </label>
          <select
            value={patient.loyaltyPlan || 'sin_definir'}
            onChange={e => onLoyaltyChange?.(e.target.value as 'si' | 'no' | 'sin_definir')}
            className={`w-full px-3 py-2 rounded-xl text-sm font-bold border transition-all outline-none focus:ring-2 cursor-pointer ${
              patient.loyaltyPlan === 'si'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 focus:ring-emerald-200'
                : patient.loyaltyPlan === 'no'
                ? 'bg-slate-50 border-slate-200 text-slate-600 focus:ring-slate-200'
                : 'bg-amber-50 border-amber-200 text-amber-700 focus:ring-amber-200'
            }`}
          >
            <option value="sin_definir">Sin definir</option>
            <option value="si">Sí — Paciente afiliado</option>
            <option value="no">No — Paciente no afiliado</option>
          </select>
          {patient.loyaltyPlanUpdatedAt && (
            <p className="text-[9px] text-slate-400 mt-1">
              Última revisión: {new Date(patient.loyaltyPlanUpdatedAt).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
