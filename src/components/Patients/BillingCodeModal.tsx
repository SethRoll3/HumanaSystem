import * as React from 'react';
import { useEffect, useState } from 'react';
import { Hash, Loader2, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { Patient, UserProfile } from '../../types';
import { checkPatientDuplicates, patientService } from '../../services/patientService';
import { logAuditAction } from '../../services/auditService';

interface BillingCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: Patient;
  currentUser: UserProfile;
  onSaved: (updated: Patient) => void;
}

export const BillingCodeModal: React.FC<BillingCodeModalProps> = ({
  isOpen,
  onClose,
  patient,
  currentUser,
  onSaved,
}) => {
  const [billingCode, setBillingCode] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setBillingCode(patient.billingCode || '');
  }, [isOpen, patient.billingCode]);

  if (!isOpen) return null;

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextCode = billingCode.trim();
    setIsSaving(true);
    try {
      const duplicateCheck = await checkPatientDuplicates({
        billingCode: nextCode || undefined,
        excludeId: patient.id,
      });
      if (duplicateCheck.billingCodeMatch) {
        throw new Error(`El código ya está registrado para ${duplicateCheck.billingCodeMatch.fullName}.`);
      }
      await patientService.updateBillingCode(patient.id, nextCode);
      await logAuditAction(
        currentUser.email || 'system@humana.com',
        'EDITAR_CODIGO_FACTURACION',
        `Paciente ${patient.fullName} (${patient.id}) actualizó su código de facturación.`
      );
      onSaved({ ...patient, billingCode: nextCode || undefined });
      toast.success('Código de facturación actualizado');
      onClose();
    } catch (error: any) {
      console.error('Error updating billing code', error);
      toast.error(error?.message || 'No se pudo actualizar el código de facturación.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Editar código de facturación">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h3 className="text-lg font-bold text-slate-800">Código de facturación</h3>
            <p className="mt-0.5 text-sm text-slate-500">{patient.fullName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-4 p-6">
          <label className="block text-xs font-bold uppercase tracking-widest text-slate-500">
            Código de facturación
            <div className="relative mt-2">
              <Hash className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={billingCode}
                onChange={event => setBillingCode(event.target.value)}
                placeholder="Ej. FAC-000123"
                className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-9 pr-3 font-mono text-sm font-bold text-slate-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </div>
          </label>
          <p className="text-xs text-slate-500">Este es el único dato del paciente que puede editar el perfil de caja.</p>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
              Cancelar
            </button>
            <button type="submit" disabled={isSaving} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isSaving ? 'Guardando…' : 'Guardar código'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
