import React, { useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

interface ImmediateTransferModalProps {
  isOpen: boolean;
  patientName: string;
  specialties: string[];
  loading: boolean;
  onClose: () => void;
  onConfirm: (specialty: string) => void;
}

export const ImmediateTransferModal: React.FC<ImmediateTransferModalProps> = ({
  isOpen, patientName, specialties, loading, onClose, onConfirm,
}) => {
  const [specialty, setSpecialty] = useState('');
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="immediate-transfer-title"
        className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="rounded-2xl bg-red-100 p-3 text-red-700"><AlertTriangle className="h-6 w-6" /></span>
            <div>
              <h2 id="immediate-transfer-title" className="text-xl font-bold text-slate-900">Transferencia inmediata</h2>
              <p className="mt-1 text-sm text-slate-600">Selecciona la especialidad para la nueva asignación de {patientName}.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={loading} aria-label="Cerrar" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>

        <label htmlFor="immediate-transfer-specialty" className="mt-6 block text-sm font-bold text-slate-700">Especialidad requerida</label>
        <select
          id="immediate-transfer-specialty"
          value={specialty}
          onChange={event => setSpecialty(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
        >
          <option value="">Seleccionar especialidad</option>
          {specialties.map(option => <option key={option} value={option}>{option}</option>)}
        </select>

        <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">
          Recepción recibirá una alerta roja para asignar otra cita dentro de 24 horas. Esta acción no modifica ni cierra la consulta actual.
        </div>
        {specialties.length === 0 && <p className="mt-3 text-sm text-red-700">No hay especialidades activas disponibles para asignar.</p>}

        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={loading} className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50">Cancelar</button>
          <button
            type="button"
            onClick={() => specialty && onConfirm(specialty)}
            disabled={!specialty || loading}
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Notificar a recepción
          </button>
        </div>
      </section>
    </div>
  );
};
