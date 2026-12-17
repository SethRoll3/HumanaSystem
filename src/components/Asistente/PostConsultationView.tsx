import * as React from 'react';
import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Loader2, AlertTriangle, CheckCircle2, X, Check } from 'lucide-react';
import { Patient, Consultation, UserProfile, Medicine, LaboratoryItem, Appointment, AmiguisSession } from '../../types.ts';
import { toast } from 'sonner';
import { PatientInfoCard } from './PatientInfoCard';
import { ConsultationInfoCard } from './ConsultationInfoCard';
import { PrescriptionStockCard } from './PrescriptionStockCard';
import { ReferralsCard } from './ReferralsCard';
import { PrintActions } from './PrintActions';
import { AmiguisBitacora } from './AmiguisBitacora';
import { getAllMedicines, getLaboratories } from '../../services/inventoryService.ts';
import { generatePrescriptionPDF, generateExamsPDF } from '../../services/pdfService';
import { openPresentationWindow, showPdfInPresentationWindow } from '../../utils/documentPresentation';
import { amiguisSessionService } from '../../services/amiguisSessionService';
import {
  buildAmiguisLabRecords,
  buildAmiguisMedicationRecords,
  buildAmiguisReferralRecords,
  buildAmiguisSessionDraft,
  sumLabTotal,
  sumMedicationTotal,
} from '../../utils/amiguisSession';

interface PostConsultationViewProps {
  patient: Patient;
  consultation: Consultation;
  appointment: Appointment;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  onBack: () => void;
  onFinished: () => void;
  onScheduleReferral: (specialty: string) => void;
  onPrint: (type: 'prescription' | 'labs' | 'medical_note') => void;
}

type MedicationDecision = { taken: boolean | null; notTakenReason?: string };

export const PostConsultationView: React.FC<PostConsultationViewProps> = ({
  patient,
  consultation,
  appointment,
  currentUser,
  allUsers,
  onBack,
  onFinished,
  onScheduleReferral,
  onPrint,
}) => {
  const [inventory, setInventory] = useState<Medicine[]>([]);
  const [laboratories, setLaboratories] = useState<LaboratoryItem[]>([]);
  const [loadingInventory, setLoadingInventory] = useState(true);
  const [loadingLaboratories, setLoadingLaboratories] = useState(true);
  const [loyaltyPlan, setLoyaltyPlan] = useState<'si' | 'no' | 'sin_definir'>(patient.loyaltyPlan || 'sin_definir');
  const [patientNames, setPatientNames] = useState({
    preferredName: patient.preferredName || '',
    responsiblePreferredName: patient.responsiblePreferredName || '',
  });
  const [session, setSession] = useState<AmiguisSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [inventoryError, setInventoryError] = useState(false);
  const [decisions, setDecisions] = useState<Record<string, MedicationDecision>>({});
  const [showFinalizeModal, setShowFinalizeModal] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const sessionPromiseRef = useRef<Promise<AmiguisSession> | null>(null);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLoyaltyPlan(patient.loyaltyPlan || 'sin_definir');
  }, [patient.id, patient.loyaltyPlan]);

  useEffect(() => {
    setPatientNames({
      preferredName: patient.preferredName || '',
      responsiblePreferredName: patient.responsiblePreferredName || '',
    });
  }, [patient.id, patient.preferredName, patient.responsiblePreferredName]);

  useEffect(() => () => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const [meds, labs] = await Promise.all([getAllMedicines(), getLaboratories()]);
        setInventory(meds);
        setLaboratories(labs);
      } catch (e) {
        console.error('Error loading inventory and laboratories:', e);
        setInventoryError(true);
      } finally {
        setLoadingInventory(false);
        setLoadingLaboratories(false);
      }
    };
    load();
  }, []);

  useEffect(() => {
    if (!appointment.id) {
      setSessionError('La cita no tiene identificador para crear la sesión de Amiguis.');
      setSessionLoading(false);
      return;
    }
    let cancelled = false;

    const init = async () => {
      setSessionLoading(true);
      setSessionError(null);
      try {
        if (!sessionPromiseRef.current) {
          sessionPromiseRef.current = (async () => {
            const existing = await amiguisSessionService.getByAppointment(appointment.id!);
            if (existing) return existing;
            return amiguisSessionService.create(buildAmiguisSessionDraft({
              appointment,
              consultation,
              patient,
              assistant: currentUser,
              medications: [],
              labs: [],
              referrals: [],
              loyaltyPlan: patient.loyaltyPlan,
            }));
          })();
        }

        const loadedSession = await sessionPromiseRef.current;
        if (cancelled) return;
        setSession(loadedSession);

        const decisionMap: Record<string, MedicationDecision> = {};
        (loadedSession.medications || []).forEach(medication => {
          decisionMap[medication.key] = {
            taken: medication.taken,
            notTakenReason: medication.notTakenReason,
          };
        });
        if (Object.keys(decisionMap).length > 0) setDecisions(decisionMap);
        setLoyaltyPlan(patient.loyaltyPlan || loadedSession.loyaltyPlan || 'sin_definir');
        setPatientNames({
          preferredName: patient.preferredName || loadedSession.patientPreferredName || '',
          responsiblePreferredName: patient.responsiblePreferredName || loadedSession.responsiblePreferredName || '',
        });
      } catch (e) {
        console.error('Error initializing Amiguis session:', e);
        sessionPromiseRef.current = null;
        if (!cancelled) setSessionError('No se pudo iniciar la sesión de Amiguis.');
      } finally {
        if (!cancelled) setSessionLoading(false);
      }
    };

    init();
    return () => { cancelled = true; };
  }, [appointment, consultation, patient, currentUser]);

  const doctorProfile = allUsers.find(u => u.uid === consultation.doctorId) || {
    uid: consultation.doctorId || '',
    name: consultation.doctorName || 'Doctor',
    specialty: consultation.doctorSpecialty || '',
    specialties: consultation.doctorSpecialty ? [consultation.doctorSpecialty] : [],
    role: 'doctor' as const,
    email: '',
  };

  const medicationRecords = buildAmiguisMedicationRecords({
    prescription: consultation.prescription || [],
    prescriptionGroups: consultation.prescriptionGroups,
    inventory,
    decisions,
  });
  const requiredMedications = medicationRecords.filter(record => record.requiresDecision);
  const takenCount = requiredMedications.filter(record => record.taken === true).length;
  const notTakenCount = requiredMedications.filter(record => record.taken === false).length;
  const unmarkedMedications = requiredMedications.filter(record => record.taken === null);
  const sessionFinalized = session?.status === 'finalized';
  const canFinalize = !!session
    && !sessionFinalized
    && !sessionLoading
    && !loadingInventory
    && !loadingLaboratories
    && !inventoryError
    && unmarkedMedications.length === 0;

  const handleLoyaltyChange = async (value: 'si' | 'no' | 'sin_definir') => {
    setLoyaltyPlan(value);
    try {
      const { doc, updateDoc } = await import('firebase/firestore');
      const { db } = await import('../../firebase/config');
      await updateDoc(doc(db, 'patients', patient.id), {
        loyaltyPlan: value,
        loyaltyPlanUpdatedAt: Date.now(),
        loyaltyPlanUpdatedBy: currentUser.name,
      });
      if (session?.id) {
        await amiguisSessionService.update(session.id, { loyaltyPlan: value });
      }
      toast.success('Plan de fidelidad actualizado');
    } catch (e) {
      console.error('Error updating loyalty plan:', e);
      toast.error('Error al actualizar el plan de fidelidad');
    }
  };

  const handleNamesChange = async (values: { preferredName: string; responsiblePreferredName: string }) => {
    try {
      const { doc, updateDoc } = await import('firebase/firestore');
      const { db } = await import('../../firebase/config');
      await updateDoc(doc(db, 'patients', patient.id), {
        preferredName: values.preferredName,
        responsiblePreferredName: values.responsiblePreferredName,
        namesUpdatedAt: Date.now(),
        namesUpdatedBy: currentUser.name,
      });
      if (session?.id) {
        await amiguisSessionService.update(session.id, {
          patientName: patient.fullName,
          patientPreferredName: values.preferredName,
          responsibleName: patient.responsibleName,
          responsiblePreferredName: values.responsiblePreferredName,
          responsiblePhone: patient.responsiblePhone,
        });
      }
      setPatientNames(values);
      toast.success('Nombres usuales actualizados');
    } catch (e) {
      console.error('Error updating patient names:', e);
      toast.error('No se pudieron actualizar los nombres');
      throw e;
    }
  };

  const handleDecision = async (key: string, taken: boolean, reason?: string) => {
    if (!session || sessionFinalized) return;
    const nextDecisions: Record<string, MedicationDecision> = {
      ...decisions,
      [key]: { taken, notTakenReason: taken ? undefined : (reason || undefined) },
    };
    setDecisions(nextDecisions);

    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(async () => {
      if (!session?.id) return;
      try {
        const medications = buildAmiguisMedicationRecords({
          prescription: consultation.prescription || [],
          prescriptionGroups: consultation.prescriptionGroups,
          inventory,
          decisions: nextDecisions,
        });
        const labs = buildAmiguisLabRecords(consultation.referralGroups, laboratories);
        const referrals = buildAmiguisReferralRecords(consultation.specialtyReferrals);
        await amiguisSessionService.update(session.id, {
          medications,
          labs,
          referrals,
          patientPreferredName: patientNames.preferredName,
          responsiblePreferredName: patientNames.responsiblePreferredName,
          loyaltyPlan,
          totals: {
            medication: sumMedicationTotal(medications),
            lab: sumLabTotal(labs),
          },
        });
      } catch (e) {
        console.error('Error saving Amiguis medication decision:', e);
        toast.error('No se pudo guardar la decisión del medicamento');
      }
    }, 350);
  };

  const handleFinalize = async () => {
    if (!session || !appointment.id || unmarkedMedications.length > 0) return;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    setFinalizing(true);
    try {
      const medications = buildAmiguisMedicationRecords({
        prescription: consultation.prescription || [],
        prescriptionGroups: consultation.prescriptionGroups,
        inventory,
        decisions,
      });
      const labs = buildAmiguisLabRecords(consultation.referralGroups, laboratories);
      const referrals = buildAmiguisReferralRecords(consultation.specialtyReferrals);

      await amiguisSessionService.finalize(
        session.id!,
        appointment.id,
        {
          patientName: patient.fullName,
          patientPreferredName: patientNames.preferredName,
          responsibleName: patient.responsibleName,
          responsiblePreferredName: patientNames.responsiblePreferredName,
          responsiblePhone: patient.responsiblePhone,
          loyaltyPlan,
          doctorId: consultation.doctorId,
          doctorName: consultation.doctorName,
          doctorSpecialty: consultation.doctorSpecialty,
          consultationDate: consultation.date,
          diagnosis: consultation.diagnosis,
          medications,
          labs,
          referrals,
          totals: {
            medication: sumMedicationTotal(medications),
            lab: sumLabTotal(labs),
          },
        },
        currentUser.uid,
        currentUser.name,
      );
      toast.success('Sesión de Amiguis finalizada');
      setShowFinalizeModal(false);
      onFinished();
    } catch (e) {
      console.error('Error finalizing Amiguis session:', e);
      toast.error('No se pudo finalizar la sesión de Amiguis');
    } finally {
      setFinalizing(false);
    }
  };

  const handlePresent = async (type: 'prescription' | 'labs') => {
    const displayName = patientNames.preferredName || patient.fullName;
    const title = type === 'prescription' ? `Receta - ${displayName}` : `Laboratorios - ${displayName}`;
    const presentationWindow = openPresentationWindow(title);
    try {
      const pdfDoctor = doctorProfile as UserProfile;
      const blobUrl = type === 'prescription'
        ? await generatePrescriptionPDF(consultation, patient, pdfDoctor, 'blob')
        : await generateExamsPDF(consultation, patient, pdfDoctor, 'blob');
      if (!blobUrl) {
        presentationWindow?.close();
        toast.error('No se pudo generar el documento para presentar');
        return;
      }
      if (presentationWindow) {
        showPdfInPresentationWindow(presentationWindow, blobUrl, title);
      } else {
        window.open(blobUrl, '_blank');
        toast.info('Si no se abrió la ventana, permite las ventanas emergentes');
      }
    } catch (e) {
      presentationWindow?.close();
      console.error('Error presenting document:', e);
      toast.error('No se pudo abrir la presentación');
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6 p-4 lg:p-6">
      <div className="flex items-center gap-4">
        <button
          onClick={onBack}
          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-slate-600" />
        </button>
        <div>
          <h2 className="text-xl font-bold text-slate-800">Acompañamiento de Pacientes</h2>
          <p className="text-sm text-slate-500">Post-consulta — {patientNames.preferredName || patient.fullName}</p>
        </div>
      </div>

      {sessionLoading && (
        <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparando sesión de Amiguis…
        </div>
      )}
      {sessionError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          <AlertTriangle className="h-4 w-4" /> {sessionError}
        </div>
      )}
      {inventoryError && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
          <AlertTriangle className="h-4 w-4" /> No se pudo cargar el inventario. No se puede finalizar la sesión hasta verificar el stock.
        </div>
      )}
      {sessionFinalized && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Esta sesión de Amiguis ya fue finalizada.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <PatientInfoCard
          patient={{
            ...patient,
            preferredName: patientNames.preferredName,
            responsiblePreferredName: patientNames.responsiblePreferredName,
            loyaltyPlan,
          }}
          onLoyaltyChange={handleLoyaltyChange}
          onNamesChange={handleNamesChange}
        />
        <ConsultationInfoCard consultation={consultation} doctorProfile={doctorProfile} />
      </div>

      <PrescriptionStockCard
        prescription={consultation.prescription || []}
        prescriptionGroups={consultation.prescriptionGroups}
        inventory={inventory}
        loading={loadingInventory}
        decisions={decisions}
        onDecision={handleDecision}
        readOnly={!session || sessionFinalized}
      />

      <ReferralsCard
        referralGroups={consultation.referralGroups}
        specialtyReferrals={consultation.specialtyReferrals}
        laboratories={laboratories}
        loadingLaboratories={loadingLaboratories}
        onScheduleReferral={onScheduleReferral}
      />

      <AmiguisBitacora patient={patient} />

      <PrintActions
        consultation={consultation}
        patient={patient}
        doctorProfile={doctorProfile as UserProfile}
        onPrint={onPrint}
        onPresent={handlePresent}
      />

      <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-indigo-900">Finalizar sesión de Amiguis</h3>
            <p className="mt-1 text-xs text-slate-500">
              Marca todos los medicamentos internos con stock antes de finalizar. La cita dejará de aparecer en Acompañamiento.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700">Se lo llevó: {takenCount}</span>
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-700">No se lo llevó: {notTakenCount}</span>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-700">Pendientes: {unmarkedMedications.length}</span>
            </div>
            {unmarkedMedications.length > 0 && (
              <p className="mt-2 text-xs font-bold text-amber-700">
                Faltan {unmarkedMedications.length} {unmarkedMedications.length === 1 ? 'medicamento' : 'medicamentos'} por marcar.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFinalizeModal(true)}
            disabled={!canFinalize}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCircle2 className="h-4 w-4" /> Finalizar sesión
          </button>
        </div>
      </div>

      {showFinalizeModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => !finalizing && setShowFinalizeModal(false)}>
          <div role="dialog" aria-modal="true" aria-label="Finalizar sesión de Amiguis" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Finalizar sesión de Amiguis</h3>
                <p className="mt-1 text-sm text-slate-500">Paciente: {patientNames.preferredName || patient.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowFinalizeModal(false)}
                disabled={finalizing}
                aria-label="Cerrar"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Se lo llevó</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-800">{takenCount}</p>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-red-700">No se lo llevó</p>
                  <p className="mt-1 text-2xl font-bold text-red-800">{notTakenCount}</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Pendientes</p>
                  <p className="mt-1 text-2xl font-bold text-amber-800">{unmarkedMedications.length}</p>
                </div>
              </div>

              {notTakenCount > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">No se los llevó</p>
                  <ul className="mt-2 space-y-1 text-sm text-slate-700">
                    {requiredMedications.filter(record => record.taken === false).map(record => (
                      <li key={record.key} className="rounded-lg bg-slate-50 px-3 py-2">
                        <span className="font-semibold">{record.name}</span>
                        {record.notTakenReason && <span className="text-slate-500"> — {record.notTakenReason}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {unmarkedMedications.length > 0 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700">
                  Debes marcar todos los medicamentos internos con stock antes de finalizar.
                </p>
              )}

              <p className="text-xs text-slate-500">
                Al finalizar, la sesión quedará en el historial y la cita desaparecerá de Acompañamiento hasta una nueva cita.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setShowFinalizeModal(false)}
                disabled={finalizing}
                className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleFinalize}
                disabled={finalizing || unmarkedMedications.length > 0}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {finalizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Finalizar sesión
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
