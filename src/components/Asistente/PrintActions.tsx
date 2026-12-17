import * as React from 'react';
import { Printer, Pill, FlaskConical, FileText, Monitor } from 'lucide-react';
import { Consultation, UserProfile } from '../../types.ts';

interface PrintActionsProps {
  consultation: Consultation;
  patient: { fullName: string };
  doctorProfile: UserProfile;
  onPrint: (type: 'prescription' | 'labs' | 'medical_note') => void;
  onPresent: (type: 'prescription' | 'labs') => void;
}

export const PrintActions: React.FC<PrintActionsProps> = ({
  consultation,
  patient,
  doctorProfile,
  onPrint,
  onPresent,
}) => {
  const hasPrescription = (consultation.prescription && consultation.prescription.length > 0) ||
    (consultation.prescriptionGroups && consultation.prescriptionGroups.some(g => g.items && g.items.length > 0));
  const hasLabs = (consultation.referralGroups && consultation.referralGroups.length > 0) ||
    (consultation.exams && consultation.exams.length > 0);
  const hasMedicalNote = !!consultation.medicalNote;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-slate-50 px-5 py-3 border-b border-slate-100 flex items-center gap-2">
          <Printer className="w-4 h-4 text-slate-600" />
          <h3 className="text-sm font-bold text-slate-800">Imprimir Documentos</h3>
        </div>
        <div className="p-5 flex flex-wrap gap-3">
          <button
            onClick={() => onPrint('prescription')}
            disabled={!hasPrescription}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Pill className="w-3.5 h-3.5" /> Imprimir Receta
          </button>
          <button
            onClick={() => onPrint('labs')}
            disabled={!hasLabs}
            className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FlaskConical className="w-3.5 h-3.5" /> Imprimir Laboratorios
          </button>
          <button
            onClick={() => onPrint('medical_note')}
            disabled={!hasMedicalNote}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-700 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FileText className="w-3.5 h-3.5" /> Imprimir Nota Médica
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
        <div className="bg-indigo-50 px-5 py-3 border-b border-indigo-100 flex items-center gap-2">
          <Monitor className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-indigo-800">Presentar en Pantalla</h3>
        </div>
        <div className="p-5 flex flex-wrap gap-3">
          <button
            onClick={() => onPresent('prescription')}
            disabled={!hasPrescription}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Monitor className="w-3.5 h-3.5" /> Presentar Receta
          </button>
          <button
            onClick={() => onPresent('labs')}
            disabled={!hasLabs}
            className="flex items-center gap-2 px-4 py-2.5 bg-sky-600 text-white rounded-xl text-xs font-bold hover:bg-sky-700 transition shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FlaskConical className="w-3.5 h-3.5" /> Presentar Laboratorios
          </button>
        </div>
        <p className="px-5 pb-4 text-[11px] text-slate-500">
          Abre el PDF generado en una ventana nueva, listo para proyectar.
        </p>
      </div>
    </div>
  );
};
