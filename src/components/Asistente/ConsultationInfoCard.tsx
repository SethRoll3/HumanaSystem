import * as React from 'react';
import { Calendar, Stethoscope, Clock, FileText } from 'lucide-react';
import { Consultation, UserProfile } from '../../types.ts';

interface ConsultationInfoCardProps {
  consultation: Consultation;
  doctorProfile: UserProfile | { uid: string; name: string; specialty: string; specialties: string[]; role: string; email: string };
}

export const ConsultationInfoCard: React.FC<ConsultationInfoCardProps> = ({ consultation, doctorProfile }) => {
  const consultationDate = consultation.date ? new Date(consultation.date) : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="bg-blue-50 px-5 py-3 border-b border-blue-100 flex items-center gap-2">
        <Calendar className="w-4 h-4 text-blue-600" />
        <h3 className="text-sm font-bold text-blue-800">Datos de la Cita</h3>
      </div>
      <div className="p-5 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Fecha</p>
            <p className="text-sm font-semibold text-slate-800">
              {consultationDate
                ? consultationDate.toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'medium' })
                : 'N/A'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Hora</p>
            <p className="text-sm font-semibold text-slate-800">
              {consultationDate
                ? consultationDate.toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })
                : 'N/A'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Tipo</p>
            <p className="text-sm font-semibold text-slate-800">{consultation.consultationType || 'N/A'}</p>
          </div>
        </div>
        <div className="pt-2 border-t border-slate-100">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Doctor</p>
          <p className="text-sm font-semibold text-slate-800">Dr. {doctorProfile.name}</p>
          {doctorProfile.specialty && (
            <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200 uppercase">
              {doctorProfile.specialty}
            </span>
          )}
        </div>
        {consultation.diagnosis && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Diagnóstico</p>
            <p className="text-xs text-slate-700 leading-relaxed">{consultation.diagnosis}</p>
          </div>
        )}
      </div>
    </div>
  );
};