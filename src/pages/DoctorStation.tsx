import * as React from 'react';
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import {
  Loader2, CheckCircle, Plus, AlertTriangle,
  Calendar as CalendarIcon, List, LayoutGrid,
  FileText, Clock, Book, ChevronDown,
  X, Video, Users, Stethoscope, Palette, History
} from 'lucide-react';
import { toast } from 'sonner';
import { collection, addDoc, doc, Timestamp, updateDoc, query, where, getDocs, getDoc, DocumentSnapshot, runTransaction, orderBy, onSnapshot, limit, writeBatch } from 'firebase/firestore';
import { db } from '../firebase/config';
import { motion, AnimatePresence } from 'framer-motion';

import { Patient, Consultation, UserProfile, PrescriptionItem, PrescriptionGroup, ReferralGroup, SpecialtyReferral, Appointment, ResonanceOrder, EegOrder } from '../types.ts';
import { getSpecialties } from '../services/inventoryService.ts';
import { getSpecialtyColor, SPECIALTY_LEGEND_BASE } from '../utils/specialtyColors';
import { MainLayout } from '../components/Layout/MainLayout';
import { AdminPanel } from './AdminPanel';
import { AccountingDashboard } from '../components/Admin/AccountingDashboard';
import { StudyResultsQueue } from '../components/Admin/StudyResultsQueue';
import { UserProfileSettings } from './UserProfileSettings';
import { StepDiagnosis } from '../components/Wizard/StepDiagnosis';
import { StepExams } from '../components/Wizard/StepExams';
import { StepFinalize } from '../components/Wizard/StepFinalize';
import { StepPrescription } from '../components/Wizard/StepPrescription';
import { ConsultationDetail } from '../components/History/ConsultationDetail';
import { HistoryList } from '../components/History/HistoryList';
import { MedicineNormalizationPage } from '../components/Resident/MedicineNormalizationPage';
import { QuickPatientModal } from '../components/Patients/QuickPatientModal';
import { PatientModal } from '../components/Patients/PatientModal';
import { Cuaderno } from '../components/Patients/Cuaderno';
import { ConsultationVitalsCard } from '../components/Wizard/ConsultationVitalsCard';
import { PatientListView } from '../components/Patients/PatientListView';
import { PatientDetailView } from '../components/Patients/PatientDetailView';
import { CreateAppointmentModal } from '../components/Appointments/CreateAppointmentModal';
import { AppointmentDetailsModal } from '../components/Appointments/AppointmentDetailsModal';
import { ResidentIntakeModal } from '../components/Appointments/ResidentIntakeModal';
import { ResidentClinicalFormModal } from '../components/Appointments/ResidentClinicalFormModal';
import { ResidentMedicationModal } from '../components/Resident/ResidentMedicationModal';
import { AgendaListView } from '../components/Appointments/AgendaListView';
import { AvailabilityView } from '../components/Availability/AvailabilityView';
import { AppointmentCalendar } from './AppointmentCalendar';
import { PostConsultationView } from '../components/Asistente/PostConsultationView';
import { AmiguisHistoryList } from '../components/Asistente/AmiguisHistoryList';
import { AdminHistoryTabs } from '../components/Asistente/AdminHistoryTabs';
import { ScheduleReferralModal } from '../components/Asistente/ScheduleReferralModal';
import { ImmediateTransferButton } from '../components/Appointments/ImmediateTransferButton';
import { ImmediateTransferModal } from '../components/Appointments/ImmediateTransferModal';
import { useImmediateTransfer } from '../hooks/useImmediateTransfer';
import { DoctorDayScheduleDropdown } from '../components/Appointments/DoctorDayScheduleDropdown';

import { DoctorScheduleAdmin } from '../components/Admin/DoctorScheduleManager';
import { DataQualityReport } from '../components/Admin/DataQualityReport';
import { getPatientByDPI, patientService } from '../services/patientService';
import { appointmentService } from '../services/appointmentService';
import { userService } from '../services/userService';
import { notifyConsultationFinished, notifyReceptionFollowUp, notifyAsistenteConsultationFinished } from '../services/notificationService';
import { generatePrescriptionPDF, generateExamsPDF, generateNursingPDF, generateFullFichaPDF, generateResonanceOrdersPDF, generateEegOrdersPDF, generateMedicalNotePDF } from '../services/pdfService';
import { PdfViewerModal } from '../components/ui/PdfViewerModal';
import { specialtyFormsService } from '../services/specialtyFormsService';
import { doctorScheduleService } from '../services/doctorScheduleService';
import { logAuditAction } from '../services/auditService.ts';
import { ENABLE_NURSE_RESIDENT_FLOW, hasCompleteNurseVitals, requiresNurseVitals, shouldRouteToNurse } from '../utils/nurseVitalsPolicy';

const calculateAppointmentDurationSeconds = (appt: Appointment): number => {
  const start = appt.date instanceof Date ? appt.date : new Date(appt.date as any);
  const end = appt.endDate instanceof Date ? appt.endDate : new Date(appt.endDate as any);
  const diff = end.getTime() - start.getTime();
  if (!Number.isFinite(diff) || diff <= 0) return 0;
  return Math.round(diff / 1000);
};

const formatDurationLabel = (minutes: number): string => {
  if (minutes <= 0) return 'sin duración definida';
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours > 0) {
    const hourPart = hours === 1 ? '1 hora' : `${hours} horas`;
    return `${hourPart} ${mins} minutos`;
  }
  return `${minutes} minutos`;
};

const formatCountdown = (seconds: number) => {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return {
    hours: pad(h),
    minutes: pad(m),
    seconds: pad(s),
  };
};

const generateUniquePrescriptionNumber = async (): Promise<string> => {
  const counterRef = doc(db, 'system_counters', 'prescription_number');
  const nextValue = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(counterRef);
    const currentValue = snap.exists() ? Number((snap.data() as any).current || 0) : 0;
    const safeCurrent = Number.isFinite(currentValue) && currentValue > 0 ? Math.floor(currentValue) : 0;
    const next = safeCurrent + 1;
    transaction.set(counterRef, { current: next, updatedAt: Date.now() }, { merge: true });
    return next;
  });
  return String(nextValue);
};

const AGENDA_PAGE_SIZE = 12;

interface DoctorStationProps {
  user: UserProfile;
  onLogout: () => void;
}

interface WizardFormValues {
  diagnosis: string;
  clinicalSummary: string;
  studyAndTreatmentPlan: string;
  referralNote: string;
  exams: string[];
  otherExams?: string;
  customOtherExams?: string;
  referralGroups: ReferralGroup[];
  specialtyReferrals: SpecialtyReferral[];
  prescription: PrescriptionItem[];
  prescriptionGroups: PrescriptionGroup[];
  signature: any;
  followUpText: string;
  followUpRequestText?: string;
  followUpDays?: number;
  followUpEstimatedDate?: number;
  followUpRequired?: boolean;
  noPrescriptionReasonText?: string;
  noPrescriptionReasonCategory?: string;
  omittedFields?: { [key: string]: boolean };
  isReadyToFinish: boolean;
  prescriptionNotes: string;
  medicalNote?: string;
  importantNotices: string;
  emotionalEvaluationSelections?: string[];
  specialtyFormId?: string;
  specialtyFormName?: string;
  specialtyData?: Record<string, any>;
  resonanceOrders?: ResonanceOrder[];
  eegOrders?: EegOrder[];
  autoSuggestedPathology?: string;
  selectedProfileId?: string;
  detectedPathology?: string;
  autoSuggestedProfile?: string;
  epilepsyType?: string;
  epilepsyEtiologies?: string[];
  epilepsyCrisisTypes?: string[];
}

export const DoctorStation: React.FC<DoctorStationProps> = ({ user, onLogout }) => {
  const isAdmin = user.role === 'admin';
  const isDoctor = user.role === 'doctor' || user.role === 'licenciado';
  const isNurse = user.role === 'nurse';
  const isReceptionist = user.role === 'receptionist';
  const isResident = user.role === 'resident';
  const isAsistente = user.role === 'asistente';
  const isCashier = user.role === 'cashier';

  // Roles de permisos
  const canConsult = isDoctor || isAdmin;
  const canCreateAppointment = isAdmin || isReceptionist || isCashier;
  const canCreatePatient = isAdmin || isReceptionist;

  const [activeView, setActiveView] = useState<'dashboard' | 'history' | 'patients' | 'patient_detail' | 'admin' | 'history_detail' | 'settings' | 'my_schedule' | 'medicine_normalization' | 'post_consultation' | 'study_results' | 'accounting' | 'amiguis_history'>('dashboard');
  const [allowDoctorSelfManage, setAllowDoctorSelfManage] = useState(false);

  // ESTADO PARA ALTERNAR VISTA AGENDA (Lista vs Calendario)
  const [agendaViewMode, setAgendaViewMode] = useState<'list' | 'calendar' | 'availability'>('list');
  const [agendaSearchTerm, setAgendaSearchTerm] = useState('');

  // ESTADO PRINCIPAL DE WIZARD
  const [currentPatient, setCurrentPatient] = useState<Patient | null>(null);
  const [currentConsultationId, setCurrentConsultationId] = useState<string | null>(null);
  const [currentAppointmentId, setCurrentAppointmentId] = useState<string | null>(null);
  const [currentAppointmentDate, setCurrentAppointmentDate] = useState<Date | null>(null);
  const [step, setStep] = useState(0);
  const [finalizeNavigationRequest, setFinalizeNavigationRequest] = useState(0);
  const focusConfirmationsOnFinalizeRef = useRef(false);
  // Scroll a un campo específico al cambiar de paso (tareas 1 y 4)
  const pendingFieldScrollRef = useRef<string | null>(null);

  const [todaysAppointments, setTodaysAppointments] = useState<Appointment[]>([]);
  const [residentAppointments, setResidentAppointments] = useState<Appointment[]>([]);
  const [searchAppointments, setSearchAppointments] = useState<Appointment[] | null>(null);
  const [isLoadingSearch, setIsLoadingSearch] = useState(false);
  const [isLoadingAgenda, setIsLoadingAgenda] = useState(true);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [agendaPage, setAgendaPage] = useState(1);
  const [agendaDateFilter, setAgendaDateFilter] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Estados para Detalle de Historial
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [selectedHistoryConsultation, setSelectedHistoryConsultation] = useState<Consultation | null>(null);
  const [historyPatient, setHistoryPatient] = useState<Patient | null>(null);
  const [receptionistName, setReceptionistName] = useState<string>('Desconocido');

  // Estados para modales de citas
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [showAppointmentDetailsModal, setShowAppointmentDetailsModal] = useState(false);
  const [showResidentIntakeModal, setShowResidentIntakeModal] = useState(false);
  const [showResidentClinicalModal, setShowResidentClinicalModal] = useState(false);
  const [residentClinicalAppointment, setResidentClinicalAppointment] = useState<Appointment | null>(null);
  const [pdfModal, setPdfModal] = useState<{ blobUrl: string; filename: string } | null>(null);
  const [residentClinicalPatient, setResidentClinicalPatient] = useState<Patient | null>(null);
  const [residentMedicationPatient, setResidentMedicationPatient] = useState<Patient | null>(null);

  // Estados para Entrega con Excepciones (Enfermería)
  const [showDeliveryOverrideModal, setShowDeliveryOverrideModal] = useState(false);
  const [deliveryOverrideReason, setDeliveryOverrideReason] = useState('');

  // ESTADO PARA MODAL DE ÉXITO (FINALIZAR)
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [lastFinishedConsultation, setLastFinishedConsultation] = useState<Consultation | null>(null);
  const [lastFinishedPatient, setLastFinishedPatient] = useState<Patient | null>(null);

  // ESTADO PARA MODAL DE CALIDAD DE DATOS
  const [showQualityReport, setShowQualityReport] = useState(false);
  const [isCreatingAppointment, setIsCreatingAppointment] = useState(false);

  // ESTADOS PARA VISTA POST-CONSULTA (ASISTENTE)
  const [postConsultationPatient, setPostConsultationPatient] = useState<Patient | null>(null);
  const [postConsultationData, setPostConsultationData] = useState<Consultation | null>(null);
  const [postConsultationAppointment, setPostConsultationAppointment] = useState<Appointment | null>(null);
  const [asistentePatientIds, setAsistentePatientIds] = useState<Set<string>>(new Set());
  const [showScheduleReferralModal, setShowScheduleReferralModal] = useState(false);
  const [scheduleReferralSpecialty, setScheduleReferralSpecialty] = useState('');

  // ESTADOS PARA CREAR CITA Y PACIENTE
  const [showCreateAppointmentModal, setShowCreateAppointmentModal] = useState(false);
  const [showQuickPatientModal, setShowQuickPatientModal] = useState(false); // Modal para crear paciente
  const [allPatients, setAllPatients] = useState<Patient[]>([]);
  const [allDoctors, setAllDoctors] = useState<UserProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [preSelectedPatientId, setPreSelectedPatientId] = useState<string | null>(null); // Para seleccionar al nuevo paciente
  const [currentConsultationType, setCurrentConsultationType] = useState<'Nueva' | 'Reconsulta' | undefined>(undefined);
  const [previousDiagnoses, setPreviousDiagnoses] = useState<Consultation[]>([]);
  const [currentModality, setCurrentModality] = useState<'Virtual' | 'Presencial' | undefined>(undefined);

  const [patientSearchTerm, setPatientSearchTerm] = useState('');
  const [patientList, setPatientList] = useState<Patient[]>([]);
  const [patientListLoading, setPatientListLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // PAGINATION & PATIENT MODAL STATE
  const [patientPage, setPatientPage] = useState(1);
  const [patientLastDocs, setPatientLastDocs] = useState<Record<number, DocumentSnapshot | null>>({});
  const [hasMorePatients, setHasMorePatients] = useState(false);
  const [showPatientModal, setShowPatientModal] = useState(false);

  const topRef = useRef<HTMLDivElement>(null);
  const consultationTimerRef = useRef<number | null>(null);

  const [consultationDurationSeconds, setConsultationDurationSeconds] = useState<number | null>(null);
  const [consultationRemainingSeconds, setConsultationRemainingSeconds] = useState<number | null>(null);
  const [isConsultationDurationExceeded, setIsConsultationDurationExceeded] = useState(false);
  const [consultationDurationLabel, setConsultationDurationLabel] = useState<string | null>(null);

  const [importantNoticesList, setImportantNoticesList] = useState<Consultation[]>([]);
  const [loadingImportantNotices, setLoadingImportantNotices] = useState(false);
  const [hasUnseenImportantNotices, setHasUnseenImportantNotices] = useState(false);
  const [isCuadernoExpanded, setIsCuadernoExpanded] = useState(true);
  const [showSpecialtyLegend, setShowSpecialtyLegend] = useState(false);
  const [specialtyLegendNames, setSpecialtyLegendNames] = useState<string[]>(SPECIALTY_LEGEND_BASE);

  // Catálogo real de especialidades para la guía de colores
  useEffect(() => {
    let cancelled = false;
    getSpecialties()
      .then(list => {
        if (cancelled) return;
        const names = list.map(s => s.name).filter(Boolean);
        if (names.length > 0) setSpecialtyLegendNames(names);
      })
      .catch(() => { /* se mantiene la lista base */ });
    return () => { cancelled = true; };
  }, []);

  // Diagnósticos anteriores para reconsultas (se muestran en el header)
  useEffect(() => {
    if (!currentPatient?.id || currentConsultationType !== 'Reconsulta') {
      setPreviousDiagnoses([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const q = query(collection(db, 'consultations'), where('patientId', '==', currentPatient.id), limit(50));
        const snap = await getDocs(q);
        const list = snap.docs
          .map(d => ({ id: d.id, ...(d.data() as any) } as Consultation))
          .filter(c => (c.status === 'finished' || c.status === 'delivered') && typeof c.diagnosis === 'string' && c.diagnosis.trim().length > 0)
          .sort((a, b) => (b.date || 0) - (a.date || 0));
        if (!cancelled) setPreviousDiagnoses(list);
      } catch (error) {
        console.error('No se pudieron cargar los diagnósticos anteriores', error);
        if (!cancelled) setPreviousDiagnoses([]);
      }
    })();
    return () => { cancelled = true; };
  }, [currentPatient?.id, currentConsultationType]);

  // --- LÓGICA DE PACIENTE FORÁNEO ---
  const isForeignPatient = (p: Patient | null) => {
    if (!p || !p.address) return false;
    return p.address.country !== 'Guatemala' || p.address.department !== 'Guatemala';
  };

  const methods = useForm<WizardFormValues>({
    defaultValues: { diagnosis: '', clinicalSummary: '', studyAndTreatmentPlan: '', signature: null, prescription: [], prescriptionGroups: [{ id: 'group-1', title: 'Receta', items: [], notes: '' }], exams: [], referralGroups: [], specialtyReferrals: [], isReadyToFinish: false, followUpText: '', followUpRequestText: '', followUpDays: undefined, followUpEstimatedDate: undefined, followUpRequired: false, prescriptionNotes: '', medicalNote: '', importantNotices: '', emotionalEvaluationSelections: [], specialtyFormId: undefined, specialtyFormName: undefined, specialtyData: {}, resonanceOrders: undefined, eegOrders: undefined, selectedProfileId: undefined, detectedPathology: undefined, autoSuggestedProfile: undefined, epilepsyType: undefined, epilepsyEtiologies: [], epilepsyCrisisTypes: [] }
  });

  const formValues = methods.watch();

  useEffect(() => {
    const loadAllUsers = async () => {
      try {
        const users = await userService.getAllUsers();
        setAllUsers(users);
      } catch (error) {
        console.error("Error loading users", error);
      }
    };

    const loadSettings = async () => {
      try {
        const s = await doctorScheduleService.getGlobalSettings();
        setAllowDoctorSelfManage(s.allowDoctorSelfManage);
        // Quality report check for admins (uses same settings doc)
        if (isAdmin) {
          const reportTime = s.qualityReportTime || '16:00';
          const [h, m] = reportTime.split(':').map(Number);

          // Fecha y hora actuales en Guatemala (no depender de la zona del equipo)
          let gtHour = 0;
          let gtMinute = 0;
          let today = '';
          try {
            const parts = new Intl.DateTimeFormat('en-CA', {
              timeZone: 'America/Guatemala',
              year: 'numeric', month: '2-digit', day: '2-digit',
              hour: '2-digit', minute: '2-digit', hour12: false,
            }).formatToParts(new Date());
            const getPart = (type: string) => parts.find(p => p.type === type)?.value || '';
            today = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
            gtHour = Number(getPart('hour')) % 24;
            gtMinute = Number(getPart('minute'));
          } catch {
            const now = new Date();
            today = now.toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });
            gtHour = now.getHours();
            gtMinute = now.getMinutes();
          }

          if (gtHour > h || (gtHour === h && gtMinute >= m)) {
            // 1) Revisión local (rápida)
            let reviewed = localStorage.getItem('qualityReport_lastReviewed') === today;

            // 2) Revisión global del día en Firestore (cualquier admin/dispositivo)
            if (!reviewed) {
              try {
                const snap = await getDocs(query(
                  collection(db, 'quality_reviews'),
                  where('dateKey', '==', today),
                  limit(10)
                ));
                reviewed = snap.docs.some(d => {
                  const data = d.data() as any;
                  // Excluir revisiones de normalización (tienen startDate/endDate)
                  return data && (data.type === 'daily_quality_report' || (!data.startDate && !data.endDate));
                });
              } catch (error) {
                console.warn('No se pudo verificar la revisión diaria en Firestore:', error);
              }
            }

            if (reviewed) {
              localStorage.setItem('qualityReport_lastReviewed', today);
            } else {
              setShowQualityReport(true);
            }
          }
        }
      } catch (e) {
        console.error('Error loading doctor schedule settings', e);
      }
    };

    loadAllUsers();
    loadSettings();
  }, [isAdmin]);

  useEffect(() => {
    if (activeView === 'patients') {
      loadPatientsList();
    }
  }, [activeView]);

  useEffect(() => {
    return () => {
      if (consultationTimerRef.current !== null) {
        window.clearInterval(consultationTimerRef.current);
      }
      // Marcar consulta activa como abandoned si el doctor cierra sesión o navega away
      if (currentConsultationId && user?.uid) {
        const ref = doc(db, 'consultations', currentConsultationId);
        updateDoc(ref, { status: 'abandoned' }).catch(() => {});
      }
    };
  }, []);

  // Scroll to the required confirmations when "Cerrar Consulta" opens the final step.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (!topRef.current) return;

      // Tarea 1/4: si hay un campo pendiente de scroll, ir directo a él
      const pendingField = pendingFieldScrollRef.current;
      if (pendingField) {
        pendingFieldScrollRef.current = null;
        const el = document.getElementById(pendingField);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('ring-4', 'ring-amber-400');
          setTimeout(() => el.classList.remove('ring-4', 'ring-amber-400'), 2500);
          return;
        }
      }

      const scrollParent = topRef.current.closest('.overflow-y-auto');
      const confirmations = focusConfirmationsOnFinalizeRef.current && step === 4
        ? topRef.current.querySelector<HTMLElement>('[data-required-confirmations]')
        : null;

      if (confirmations && scrollParent) {
        const targetTop = confirmations.getBoundingClientRect().top
          - scrollParent.getBoundingClientRect().top
          + scrollParent.scrollTop
          - 16;
        scrollParent.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else if (confirmations) {
        confirmations.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (scrollParent) {
        scrollParent.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        topRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      focusConfirmationsOnFinalizeRef.current = false;
    });

    return () => window.cancelAnimationFrame(frame);
  }, [step, finalizeNavigationRequest]);

  // Autosave Draft
  useEffect(() => {
    if (currentConsultationId && step > 0 && formValues) {
      const draftKey = `draft_${currentConsultationId}`;
      localStorage.setItem(draftKey, JSON.stringify(formValues));
    }
  }, [formValues, currentConsultationId, step]);

  useEffect(() => {
    if (!currentPatient) {
      if (consultationTimerRef.current !== null) {
        window.clearInterval(consultationTimerRef.current);
      }
      consultationTimerRef.current = null;
      setConsultationDurationSeconds(null);
      setConsultationRemainingSeconds(null);
      setIsConsultationDurationExceeded(false);
      setConsultationDurationLabel(null);
      setImportantNoticesList([]);
      setHasUnseenImportantNotices(false);
    }
  }, [currentPatient]);

  const refreshImportantNoticesState = (items: Consultation[]) => {
    const hasUnseen = items.some(item => {
      const text = item.importantNotices;
      if (!text || !text.trim()) return false;
      const seenBy = (item as any).importantNoticesSeenBy as string[] | undefined;
      return !(seenBy || []).includes(user.uid);
    });
    setHasUnseenImportantNotices(hasUnseen);
  };

  const handleMarkImportantNoticeSeen = async (item: Consultation) => {
    const currentSeen = (item as any).importantNoticesSeenBy as string[] | undefined;
    if (!item.id || (currentSeen || []).includes(user.uid)) return;
    try {
      const consRef = doc(db, 'consultations', item.id);
      const updatedSeen = [...(currentSeen || []), user.uid];
      await updateDoc(consRef, { importantNoticesSeenBy: updatedSeen });
      const updatedList = importantNoticesList.map(c =>
        c.id === item.id ? { ...c, importantNoticesSeenBy: updatedSeen } : c
      );
      setImportantNoticesList(updatedList);
      refreshImportantNoticesState(updatedList);
    } catch (error) {
      console.error('Error al marcar aviso como visto', error);
      toast.error('No se pudo marcar el aviso como visto');
    }
  };

  const loadImportantNotices = async (patientId: string) => {
    setLoadingImportantNotices(true);
    try {
      const notices = await patientService.getImportantNotices(patientId);
      setImportantNoticesList(notices);
      refreshImportantNoticesState(notices);
    } catch (error) {
      console.error("Error loading important notices", error);
    } finally {
      setLoadingImportantNotices(false);
    }
  };

  const getAgendaDateRange = (dateStr: string) => {
    if (dateStr) {
      const start = new Date(dateStr);
      start.setHours(0, 0, 0, 0);
      const end = new Date(dateStr);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return { start, end: undefined as Date | undefined };
  };

  const fetchAgendaPage = async (useResidentList: boolean) => {
    try {
      const filterId = isDoctor ? user.uid : undefined;
      const { start, end } = getAgendaDateRange(agendaDateFilter);

      let baseConstraints: any[] = [
        where('date', '>=', Timestamp.fromDate(start)),
        orderBy('date', 'asc')
      ];
      if (end) {
        baseConstraints.splice(1, 0, where('date', '<=', Timestamp.fromDate(end)));
      }
      if (filterId) {
        baseConstraints.unshift(where('doctorId', '==', filterId));
      }

      const q = query(collection(db, 'appointments'), ...baseConstraints);
      const snapshot = await getDocs(q);

      const processedApps = await Promise.all(snapshot.docs.map(async docSnap => {
        const app = { id: docSnap.id, ...docSnap.data() } as Appointment;
        let pName = app.patientName;

        // Si el nombre es desconocido, intentar resolverlo
        if ((!pName || pName === 'Desconocido') && app.patientId) {
          try {
            // Primero ver si lo tenemos en la lista cargada (si existe)
            const inList = allPatients.find(p => p.id === app.patientId);
            if (inList) {
              pName = inList.fullName;
              // Arreglar en BD
              appointmentService.resolveAndFixPatientName(app.id!, app.patientId);
            } else {
              // Si no, buscarlo directamente (getPatientByDPI maneja varios fallbacks)
              const p = await getPatientByDPI(app.patientId);
              if (p) {
                pName = p.fullName;
                // Arreglar en BD
                appointmentService.resolveAndFixPatientName(app.id!, app.patientId);
              }
            }
          } catch (e) {
            console.error("Error resolving patient name in agenda:", e);
          }
        }

        return {
          ...app,
          patientName: pName || 'Desconocido',
          date: app.date instanceof Timestamp ? app.date.toDate() : new Date(app.date),
          endDate: app.endDate instanceof Timestamp ? app.endDate.toDate() : new Date(app.endDate),
          createdAt: app.createdAt instanceof Timestamp ? app.createdAt.toDate() : app.createdAt
        };
      }));

      if (useResidentList) {
        setResidentAppointments(processedApps);
      } else {
        setTodaysAppointments(processedApps);
      }
      // Reset page when fetching new data
      setAgendaPage(1);
    } catch (error: any) {
      console.error("Error loading appointments:", error);
    }
  };

  // Suscripción en tiempo real a las citas (reemplaza polling de 60s)
  useEffect(() => {
    if (agendaViewMode !== 'list') return;

    setIsLoadingAgenda(true);
    const filterId = isDoctor ? user.uid : undefined;
    const { start, end } = getAgendaDateRange(agendaDateFilter);
    const useResidentList = isResident;

    let baseConstraints: any[] = [
      where('date', '>=', Timestamp.fromDate(start)),
      orderBy('date', 'asc'),
      limit(200)
    ];
    if (end) {
      baseConstraints.splice(1, 0, where('date', '<=', Timestamp.fromDate(end)));
    }
    if (filterId) {
      baseConstraints.unshift(where('doctorId', '==', filterId));
    }

    const q = query(collection(db, 'appointments'), ...baseConstraints);

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      // Primera pasada: procesar fechas y recopilar IDs de pacientes desconocidos
      const unknownPatientIds = new Set<string>();
      const rawApps = snapshot.docs.map(docSnap => {
        const app = { id: docSnap.id, ...docSnap.data() } as Appointment;
        const pName = app.patientName;
        if ((!pName || pName === 'Desconocido') && app.patientId) {
          const inList = allPatients.find(p => p.id === app.patientId);
          if (inList) {
            app.patientName = inList.fullName;
          } else {
            unknownPatientIds.add(app.patientId);
          }
        }
        return {
          ...app,
          date: app.date instanceof Timestamp ? app.date.toDate() : new Date(app.date),
          endDate: app.endDate instanceof Timestamp ? app.endDate.toDate() : new Date(app.endDate),
          createdAt: app.createdAt instanceof Timestamp ? app.createdAt.toDate() : app.createdAt
        };
      });

      // Batch query para resolver nombres desconocidos (chunks de 30) — NO BLOQUEA el state update
      if (unknownPatientIds.size > 0) {
        try {
          const ids = Array.from(unknownPatientIds);
          const chunks: string[][] = [];
          for (let i = 0; i < ids.length; i += 30) {
            chunks.push(ids.slice(i, i + 30));
          }
          const patientSnaps = await Promise.all(
            chunks.map(chunk => getDocs(query(collection(db, 'patients'), where('__name__', 'in', chunk), limit(30))))
          );
          const patientMap = new Map<string, string>();
          patientSnaps.forEach(snap => {
            snap.docs.forEach(d => {
              const data = d.data() as any;
              if (data.fullName) patientMap.set(d.id, data.fullName);
            });
          });

          // Segunda pasada: resolver nombres (solo client-side, sin write-back)
          rawApps.forEach(app => {
            if ((!app.patientName || app.patientName === 'Desconocido') && app.patientId) {
              const resolved = patientMap.get(app.patientId);
              if (resolved) {
                app.patientName = resolved;
              }
            }
          });
        } catch (nameErr) {
          console.error("Error resolving patient names in agenda snapshot:", nameErr);
        }
      }

      const processedApps = rawApps.map(app => ({
        ...app,
        patientName: app.patientName || 'Desconocido'
      }));

      if (useResidentList) {
        setResidentAppointments(processedApps);
      } else {
        setTodaysAppointments(processedApps);
      }
      setAgendaPage(1);
      setIsLoadingAgenda(false);

      // Auto-cierre de respaldo: si el doctor nunca finalizó la consulta,
      // se cierra 1h después del fin estimado y queda como no contabilizable.
      try {
        const closedCount = await appointmentService.autoCheckOutExpired(processedApps);
        if (closedCount > 0) console.log(`Auto-cerradas ${closedCount} cita(s) sin finalización del doctor.`);
      } catch (autoErr) {
        console.error('Error en auto-cierre de citas:', autoErr);
      }
    }, (error) => {
      console.error("Error in agenda snapshot:", error);
    });

    return () => unsubscribe();
  }, [user.uid, isDoctor, isResident, agendaViewMode, agendaDateFilter]);

  // One-time background fix: resolve patient names in Firestore AFTER initial load settles
  // This avoids the write-back cascade inside onSnapshot
  const hasFixedNamesRef = useRef(false);
  useEffect(() => {
    if (hasFixedNamesRef.current) return;
    if (todaysAppointments.length === 0) return;
    const unknowns = todaysAppointments.filter(a =>
      (!a.patientName || a.patientName === 'Desconocido') && a.patientId
    );
    if (unknowns.length === 0) return;
    hasFixedNamesRef.current = true;
    const timer = setTimeout(() => {
      unknowns.forEach(a => {
        appointmentService.resolveAndFixPatientName(a.id!, a.patientId!);
      });
    }, 3000);
    return () => clearTimeout(timer);
  }, [todaysAppointments]);

  // Auto-cierre de consultas stale (>24h sin finalizar)
  const hasCleanedStaleRef = useRef(false);
  useEffect(() => {
    if (hasCleanedStaleRef.current) return;
    if (!user?.uid) return;
    hasCleanedStaleRef.current = true;

    const cleanupStaleConsultations = async () => {
      try {
        const twentyFourHoursAgo = Date.now() - (24 * 60 * 60 * 1000);
        const q = query(
          collection(db, 'consultations'),
          where('doctorId', '==', user.uid),
          where('status', '==', 'in_progress'),
          where('date', '<', twentyFourHoursAgo),
          limit(50)
        );
        const snap = await getDocs(q);
        if (snap.empty) return;

        const batch = writeBatch(db);
        snap.docs.forEach(d => {
          batch.update(doc(db, 'consultations', d.id), {
            status: 'abandoned'
          });
        });
        await batch.commit();

        toast.info(`Se cerraron ${snap.size} consulta(s) que excedieron 24h sin finalizar. No contabilizan como horas trabajadas.`, { duration: 8000 });
      } catch (err) {
        console.error("Error cleaning stale consultations:", err);
      }
    };

    cleanupStaleConsultations();
  }, [user?.uid]);

  // SEARCH EN FIRESTORE (sin filtro de fecha)
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (!agendaSearchTerm.trim()) {
      setSearchAppointments(null);
      setIsLoadingSearch(false);
      return;
    }

    setIsLoadingSearch(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        let constraints: any[] = [orderBy('date', 'desc'), limit(500)];

        const q = query(collection(db, 'appointments'), ...constraints);
        const snap = await getDocs(q);
        const results: Appointment[] = [];
        snap.forEach(docSnap => {
          const raw = docSnap.data() as any;
          results.push({
            id: docSnap.id,
            ...raw,
            date: raw.date instanceof Timestamp ? raw.date.toDate() : new Date(raw.date),
            endDate: raw.endDate instanceof Timestamp ? raw.endDate.toDate() : new Date(raw.endDate),
          });
        });
        // ASISTENTE: solo citas de pacientes asignados
        const filtered = isAsistente
          ? results.filter(a => asistentePatientIds.has(a.patientId))
          : results;
        setSearchAppointments(filtered);
      } catch (e) {
        console.error("Error en search de agenda:", e);
        setSearchAppointments(null);
      } finally {
        setIsLoadingSearch(false);
      }
    }, 400);

    return () => { if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current); };
  }, [agendaSearchTerm, isDoctor, user.uid, isAsistente, asistentePatientIds]);

  // CARGAR DATOS PARA MODAL DE CITA
  const loadModalData = async () => {
    const [pats, docs] = await Promise.all([
      patientService.getAll(),
      userService.getDoctors()
    ]);
    setAllPatients(pats);
    setAllDoctors(docs);
  };

  useEffect(() => {
    if (showCreateAppointmentModal) {
      loadModalData();
    }
  }, [showCreateAppointmentModal]);

  // PACIENTES ASIGNADOS A LA ASISTENTE (filtra su agenda, igual que doctorId filtra al doctor)
  useEffect(() => {
    if (!isAsistente || !user.uid) return;
    let cancelled = false;
    const loadAssignedPatients = async () => {
      try {
        const pats = await patientService.getByAssignedAsistente(user.uid);
        if (!cancelled) setAsistentePatientIds(new Set(pats.map(p => p.id)));
      } catch (error) {
        console.error("Error loading assigned patients for asistente", error);
      }
    };
    loadAssignedPatients();
    return () => { cancelled = true; };
  }, [isAsistente, user.uid]);

  useEffect(() => {
    if (agendaViewMode === 'availability' && allDoctors.length === 0) {
      userService.getDoctors().then(setAllDoctors);
    }
  }, [agendaViewMode, allDoctors.length]);


  // --- INICIAR CONSULTA (MÁQUINA DE ESTADOS) ---
  const handleStartConsultation = async (appt: Appointment) => {
    const isNewConsultation = appt.consultationType === 'Nueva';
    const needsVitals = shouldRouteToNurse(appt.reasonForConsultation);
    // Flujo original: toda "Nueva" requiere ficha de residente.
    // Temporalmente se desactiva con ENABLE_NURSE_RESIDENT_FLOW = false.
    const requiresResidentFicha = ENABLE_NURSE_RESIDENT_FLOW && isNewConsultation;
    const residentFichaCompleted = appt.residentClinicalCompleted === true;
    const canSkipNurse = !needsVitals;
    const statusAllowsStart = appt.status === 'resident_intake' || appt.status === 'in_progress' || (canSkipNurse && appt.status === 'paid_checked_in');

    if (requiresResidentFicha && !residentFichaCompleted) {
      toast.error("Debe completarse la ficha clínica del residente antes de iniciar.");
      return;
    }

    if (needsVitals && !hasCompleteNurseVitals(appt.nurseVitals?.values)) {
      toast.error('Enfermería debe completar los seis signos vitales antes de iniciar esta consulta.');
      return;
    }

    if (!statusAllowsStart) {
      toast.error("El paciente debe pasar primero por enfermería.");
      return;
    }

    try {
      setCurrentAppointmentId(appt.id ?? null);
      setCurrentAppointmentDate(appt.date instanceof Date ? appt.date : new Date(appt.date));
      setCurrentConsultationType(appt.consultationType || 'Nueva');
      setCurrentModality(appt.modality || 'Presencial');
      const durationSeconds = calculateAppointmentDurationSeconds(appt);
      if (durationSeconds > 0) {
        const minutes = Math.round(durationSeconds / 60);
        const label = formatDurationLabel(minutes);

        if (consultationTimerRef.current !== null) {
          window.clearInterval(consultationTimerRef.current);
        }

        setConsultationDurationSeconds(durationSeconds);
        setConsultationRemainingSeconds(durationSeconds);
        setIsConsultationDurationExceeded(false);
        setConsultationDurationLabel(label);

        const intervalId = window.setInterval(() => {
          setConsultationRemainingSeconds(prev => {
            if (prev === null) return prev;
            if (prev <= 1) {
              window.clearInterval(intervalId);
              setIsConsultationDurationExceeded(true);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
        consultationTimerRef.current = intervalId;
      } else {
        setConsultationDurationSeconds(null);
        setConsultationRemainingSeconds(null);
        setIsConsultationDurationExceeded(false);
        setConsultationDurationLabel(null);
      }

      setIsSaving(true);
      const patient = await getPatientByDPI(appt.patientId);
      if (!patient) { toast.error("Error: Datos del paciente no encontrados"); return; }

      let activeConsId = '';

      if (appt.status === 'in_progress') {
        const q = query(
          collection(db, 'consultations'),
          where('patientId', '==', patient.id),
          where('status', '==', 'in_progress'),
          where('doctorId', '==', user.uid)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          activeConsId = snap.docs[0].id;
        } else {
          activeConsId = await createNewConsultationDoc(appt, patient);
        }
      } else {
        await appointmentService.startConsultation(appt.id!);
        activeConsId = await createNewConsultationDoc(appt, patient);
        setTodaysAppointments(prev => prev.map(a => a.id === appt.id ? { ...a, status: 'in_progress' } : a));
      }

      setCurrentPatient(patient);
      loadImportantNotices(patient.id);
      setCurrentConsultationId(activeConsId);

      const residentDefaults = residentFichaCompleted ? {
        specialtyFormId: appt.residentSpecialtyFormId || undefined,
        specialtyFormName: appt.residentSpecialtyFormName || undefined,
        specialtyData: appt.residentSpecialtyData || {}
      } : {};

      const consultationSnapshot = await getDoc(doc(db, 'consultations', activeConsId));
      const consultationData = consultationSnapshot.data();
      const savedOrderFields: Partial<WizardFormValues> = {};
      if (consultationData && 'resonanceOrders' in consultationData) savedOrderFields.resonanceOrders = consultationData.resonanceOrders || [];
      if (consultationData && 'eegOrders' in consultationData) savedOrderFields.eegOrders = consultationData.eegOrders || [];
      const baseForm = getEmptyForm({ ...residentDefaults, ...savedOrderFields });
      const savedDraft = localStorage.getItem(`draft_${activeConsId}`);
      if (savedDraft) {
        try {
          methods.reset({ ...baseForm, ...JSON.parse(savedDraft), ...savedOrderFields });
          toast.info("Sesión restaurada");
        } catch (e) { methods.reset(baseForm); }
      } else {
        methods.reset(baseForm);
      }

      // setStep(1); // COMENTADO: Anteriormente iniciaba en Diagnóstico
      setStep(1); // Inicia en Cuaderno (consultas anteriores)

    } catch (e) {
      console.error(e);
      toast.error("Error al iniciar consulta");
    } finally {
      setIsSaving(false);
    }
  };

  const createNewConsultationDoc = async (appt: Appointment, patient: Patient) => {
    const isForeign = isForeignPatient(patient);
    const primarySpecialty = Array.isArray(user.specialties) && user.specialties.length > 0
      ? user.specialties[0]
      : (user.specialty || '');
    const newCons = {
      status: 'in_progress' as const,
      paymentReceipt: appt.paymentReceipt || 'N/A',
      paymentAmount: appt.paymentAmount || 0,
      receptionistId: appt.confirmedBy || 'system',
      patientId: patient.id,
      patientName: patient.fullName,
      patientIsForeign: isForeign,
      doctorId: user.uid,
      doctorName: user.name,
      doctorSpecialty: primarySpecialty,
      consultationType: appt.consultationType || 'Nueva',
      modality: appt.modality || 'Presencial',
      date: Date.now(),
      appointmentId: appt.id,
      specialtyFormId: appt.residentSpecialtyFormId || null,
      specialtyFormName: appt.residentSpecialtyFormName || null,
      specialtyData: appt.residentSpecialtyData || {},
      reason: appt.reason || '',
      reasonForConsultation: appt.reasonForConsultation || '',
      residentReasonForConsultation: appt.residentReasonForConsultation || '',
      createdAt: Timestamp.now()
    };
    const ref = await addDoc(collection(db, 'consultations'), newCons);
    return ref.id;
  };

  const handleCreateAppointment = async (data: any) => {
    setIsCreatingAppointment(true);
    try {
      await appointmentService.createAppointment({
        ...data,
        goToNurse: shouldRouteToNurse(data.reasonForConsultation),
        createdBy: user.uid
      });
      toast.success("Cita agendada correctamente");
      setShowCreateAppointmentModal(false);
      setPreSelectedPatientId(null);
      return true;
    } catch (error: any) {
      console.error("Error al agendar cita:", error);
      const message = typeof error?.message === 'string' && error.message.trim()
        ? error.message
        : "Ocurrió un error al agendar la cita.";
      toast.error(message);
      return false;
    } finally {
      setIsCreatingAppointment(false);
    }
  };

  const getEmptyForm = (overrides?: Partial<WizardFormValues>) => ({
    diagnosis: '',
    clinicalSummary: '',
    studyAndTreatmentPlan: '',
    signature: null,
    prescription: [],
    prescriptionGroups: [{ id: 'group-1', title: 'Receta', items: [], notes: '' }],
    exams: [],
    referralGroups: [],
    specialtyReferrals: [],
    isReadyToFinish: false,
    followUpText: '',
    followUpRequestText: '',
    followUpDays: undefined,
    followUpEstimatedDate: undefined,
    followUpRequired: false,
    prescriptionNotes: '',
    medicalNote: '',
    importantNotices: '',
    emotionalEvaluationSelections: [],
    specialtyFormId: undefined,
    specialtyFormName: undefined,
    specialtyData: {},
    resonanceOrders: undefined,
    eegOrders: undefined,
    autoSuggestedPathology: undefined,
    selectedProfileId: undefined,
    detectedPathology: undefined,
    autoSuggestedProfile: undefined,
    ...overrides
  });

  const followUpRequestText = methods.watch('followUpRequestText');
  const resonanceOrders = methods.watch('resonanceOrders') || [];
  const eegOrders = methods.watch('eegOrders') || [];

  const isFilled = (value?: string) => typeof value === 'string' && value.trim().length > 0;

  const areResonanceOrdersComplete = resonanceOrders.length === 0 || resonanceOrders.every((order: ResonanceOrder) => isFilled(order.probableDiagnosis));
  const areEegOrdersComplete = eegOrders.length === 0 || eegOrders.every((order: EegOrder) => isFilled(order.probableDiagnosis) && isFilled(order.duration));
  const hasIncompleteOrders = (resonanceOrders.length > 0 && !areResonanceOrdersComplete) || (eegOrders.length > 0 && !areEegOrdersComplete);
  const isFollowUpMissing = currentConsultationType === 'Reconsulta' && !isFilled(followUpRequestText);
  const isClinicalSummaryMissing = !isFilled(methods.watch('clinicalSummary'));
  const nextDisabled = step === 2 && isFollowUpMissing;

  // Navegación entre pasos con desplazamiento automático al campo (tareas 1 y 4)
  const goToStep = useCallback((targetStep: number, fieldId?: string) => {
    pendingFieldScrollRef.current = fieldId || null;
    setStep(targetStep);
  }, []);

  // --- NAVEGACIÓN Y HISTORIAL ---

  const goToDetail = async (c: Consultation) => {
    setLoadingHistory(true);
    try {
      const patientId = c.patientId ? String(c.patientId) : '';
      let p = null;
      if (patientId) {
        p = await getPatientByDPI(patientId);
        if (!p) {
          toast.error("Paciente no encontrado. Se mostrará el detalle básico.");
        }
      } else {
        toast.error("Consulta sin paciente asociado. Se mostrará el detalle básico.");
      }
      setHistoryPatient(p);
      setSelectedHistoryConsultation(c);
      setShowSuccessModal(false);
      setLastFinishedConsultation(null);
      setActiveView('history_detail');
    } catch (e) {
      toast.error("Error al cargar detalle");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handlePrintDoc = async (type: 'prescription' | 'labs' | 'report' | 'full_ficha' | 'resonance_orders' | 'eeg_orders' | 'medical_note') => {
    if (!selectedHistoryConsultation || !historyPatient) return;
    try {
      const action: 'download' | 'print' | 'blob' = (isDoctor && !isNurse && !isAdmin) ? 'blob' : 'print';
      let consultationToPrint = selectedHistoryConsultation;

      let doctorProfileForPdf = user;

      if (selectedHistoryConsultation.doctorId && selectedHistoryConsultation.doctorId !== user.uid) {
        const foundDoctor = allUsers.find(u => u.uid === selectedHistoryConsultation.doctorId);
        if (foundDoctor) {
          doctorProfileForPdf = foundDoctor;
        } else {
          // Fallback if doctor profile not found in cache: create a temporary profile with stored names
          const fallbackSpecialty = (selectedHistoryConsultation as any).doctorSpecialty || "Medicina General";
          doctorProfileForPdf = {
            ...user, // Base on current user for structure
            uid: selectedHistoryConsultation.doctorId,
            name: selectedHistoryConsultation.doctorName || "Doctor",
            specialty: fallbackSpecialty,
            specialties: [fallbackSpecialty],
            role: 'doctor'
          };
        }
      }

      let blobUrl: string | null = null;
      let pdfFilename = '';

      if (type === 'prescription') {
        if (!consultationToPrint.prescriptionNumber) {
          const prescriptionNumber = await generateUniquePrescriptionNumber();
          if (consultationToPrint.id) {
            const consRef = doc(db, 'consultations', consultationToPrint.id);
            await updateDoc(consRef, { prescriptionNumber });
          }
          consultationToPrint = { ...consultationToPrint, prescriptionNumber };
          setSelectedHistoryConsultation(prev => prev ? ({ ...prev, prescriptionNumber }) : prev);
        }
        pdfFilename = `Receta_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generatePrescriptionPDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      } else if (type === 'labs') {
        pdfFilename = `Laboratorios_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generateExamsPDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      } else if (type === 'report') {
        pdfFilename = `Reporte_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generateNursingPDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      } else if (type === 'resonance_orders') {
        pdfFilename = `Ordenes_Resonancia_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generateResonanceOrdersPDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      } else if (type === 'eeg_orders') {
        pdfFilename = `Ordenes_EEG_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generateEegOrdersPDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      } else if (type === 'medical_note') {
        pdfFilename = `NotaMedica_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generateMedicalNotePDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      } else {
        pdfFilename = `FichaCompleta_${historyPatient.fullName.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
        blobUrl = await generateFullFichaPDF(consultationToPrint, historyPatient, doctorProfileForPdf, action) ?? null;
      }

      if (action === 'blob' && blobUrl) {
        setPdfModal({ blobUrl, filename: pdfFilename });
      }

      if (!isDoctor && (isNurse || isAdmin || isReceptionist) && selectedHistoryConsultation.status !== 'delivered') {
        const printedKey =
          type === 'prescription'
            ? 'prescription'
            : type === 'labs'
              ? 'labs'
              : type === 'report'
                ? 'report'
                : type === 'resonance_orders'
                  ? 'resonanceOrders'
                  : type === 'eeg_orders'
                    ? 'eegOrders'
                    : type === 'medical_note'
                      ? 'medicalNote'
                      : 'fullFicha';
        const updatedPrintedDocs = { ...(selectedHistoryConsultation.printedDocs || {}), [printedKey]: true };

        if (selectedHistoryConsultation.id) {
          const consRef = doc(db, 'consultations', selectedHistoryConsultation.id);
          await updateDoc(consRef, { printedDocs: updatedPrintedDocs });
        }

        setSelectedHistoryConsultation(prev => prev ? ({ ...prev, printedDocs: updatedPrintedDocs }) : prev);
      }

      const label =
        type === 'report'
          ? 'reporte de enfermería'
          : type === 'labs'
            ? 'labs'
            : type === 'resonance_orders'
              ? 'órdenes de resonancia'
              : type === 'eeg_orders'
                ? 'órdenes de EEG'
                : type === 'full_ficha'
                  ? 'ficha completa'
                  : 'receta';
      toast.success(action === 'blob' ? `Abriendo ${label}...` : `${action === 'print' ? 'Imprimiendo' : 'Descargando'} ${label}...`);
    } catch (e) {
      console.error("Error al generar documento", e);
      toast.error("Error al generar documento");
    }
  };

  const handlePreviewLastPrescription = async () => {
    if (!lastFinishedConsultation || !lastFinishedPatient) {
      toast.error("No hay datos suficientes para visualizar la receta.");
      return;
    }
    try {
      let consultationToPreview = lastFinishedConsultation;
      if (!consultationToPreview.prescriptionNumber) {
        const prescriptionNumber = await generateUniquePrescriptionNumber();
        if (consultationToPreview.id) {
          const consRef = doc(db, 'consultations', consultationToPreview.id);
          await updateDoc(consRef, { prescriptionNumber });
        }
        consultationToPreview = { ...consultationToPreview, prescriptionNumber };
        setLastFinishedConsultation(consultationToPreview);
      }
      await generatePrescriptionPDF(consultationToPreview, lastFinishedPatient, user, 'preview');
    } catch (e) {
      console.error("Error al previsualizar receta", e);
      toast.error("No se pudo abrir la receta en vista previa.");
    }
  };

  const hasAllRequiredDocsPrinted = (consultation: Consultation | null) => {
    if (!consultation || !consultation.printedDocs) return false;
    const { prescription, labs, resonanceOrders, eegOrders } = consultation.printedDocs;
    const basePrinted = !!prescription && !!labs;
    const hasResonanceOrders = (consultation.resonanceOrders?.length || 0) > 0;
    const hasEegOrders = (consultation.eegOrders?.length || 0) > 0;
    const ordersPrinted = (!hasResonanceOrders || !!resonanceOrders) && (!hasEegOrders || !!eegOrders);
    return basePrinted && ordersPrinted;
  };

  const attemptFinalizeDelivery = () => {
    if (hasAllRequiredDocsPrinted(selectedHistoryConsultation)) {
      finalizeDeliveryProcess();
    } else {
      setShowDeliveryOverrideModal(true);
    }
  };

  const finalizeDeliveryProcess = async (reason?: string) => {
    if (!selectedHistoryConsultation) return;
    setIsSaving(true);
    try {
      const consRef = doc(db, 'consultations', selectedHistoryConsultation.id!);
      const updateData: any = {
        status: 'delivered',
        deliveredAt: Date.now(),
        deliveredBy: user.name,
      };
      if (reason && reason.trim()) {
        updateData.nonPrintReason = reason.trim();
      }
      await updateDoc(consRef, updateData);
      if (reason && reason.trim()) {
        await logAuditAction(user.name, "Expediente Entregado", `El usuario ${user.name} ha entregado sus archivos correctamente al paciente ${historyPatient.fullName}, con archivos no impresos por la razón: ${reason.trim()}`);
      } else {
        await logAuditAction(user.name, "Expediente Entregado", `El usuario ${user.name} ha entregado sus archivos correctamente al paciente ${historyPatient.fullName}`);
      }

      toast.success("Entregado correctamente");
      setShowDeliveryOverrideModal(false);
      setActiveView('history');
    } catch (e) { toast.error("Error al finalizar"); } finally { setIsSaving(false); }
  };

  const normalizeSearch = useCallback((value: string) =>
    value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), []);

  const filteredAppointments = useMemo(() => {
    if (isAsistente) {
      return todaysAppointments.filter(appt =>
        asistentePatientIds.has(appt.patientId) && !appt.amiguisFinalizedAt
      );
    }
    return todaysAppointments.filter(appt => {
      if (isDoctor) return appt.status !== 'cancelled' && appt.status !== 'no_show';
      if (isNurse) return ENABLE_NURSE_RESIDENT_FLOW && (appt.status === 'paid_checked_in' || appt.status === 'in_progress' || appt.status === 'completed');
      if (isReceptionist || isAdmin || isCashier) return true;
      return false;
    });
  }, [todaysAppointments, isDoctor, isNurse, isReceptionist, isAdmin, isCashier, isAsistente, asistentePatientIds]);

  const normalizedAgendaSearch = useMemo(() => normalizeSearch(agendaSearchTerm), [agendaSearchTerm, normalizeSearch]);

  const baseAppointments = useMemo(() =>
    searchAppointments ?? ((ENABLE_NURSE_RESIDENT_FLOW && isResident) ? residentAppointments : filteredAppointments),
    [searchAppointments, ENABLE_NURSE_RESIDENT_FLOW, isResident, residentAppointments, filteredAppointments]);

  const searchedAppointments = useMemo(() => searchAppointments
    ? baseAppointments.filter(appt => {
        if (!normalizedAgendaSearch) return true;
        const haystack = normalizeSearch(`${appt.patientName || ''} ${appt.doctorName || ''}`);
        return haystack.includes(normalizedAgendaSearch);
      })
    : baseAppointments,
    [baseAppointments, searchAppointments, normalizedAgendaSearch, normalizeSearch]);

  // Orden inteligente para search: futuras cercanas primero, luego pasadas recientes
  const sortedAppointments = useMemo(() => searchAppointments
    ? [...searchedAppointments].sort((a, b) => {
        const now = new Date();
        const dateA = a.date instanceof Date ? a.date : new Date(a.date);
        const dateB = b.date instanceof Date ? b.date : new Date(b.date);
        const aIsPast = dateA < now;
        const bIsPast = dateB < now;
        if (aIsPast && bIsPast) return dateB.getTime() - dateA.getTime();
        if (!aIsPast && !bIsPast) return dateA.getTime() - dateB.getTime();
        return aIsPast ? 1 : -1;
      })
    : searchedAppointments,
    [searchAppointments, searchedAppointments]);

  const totalPages = useMemo(() => Math.ceil(sortedAppointments.length / AGENDA_PAGE_SIZE) || 1, [sortedAppointments]);
  const listAppointments = useMemo(() => sortedAppointments.slice((agendaPage - 1) * AGENDA_PAGE_SIZE, agendaPage * AGENDA_PAGE_SIZE), [sortedAppointments, agendaPage]);

  const handleOpenResidentIntake = async (appt: Appointment) => {
    try {
      const patient = await getPatientByDPI(appt.patientId);
      if (!patient) {
        toast.error("No se encontró el paciente");
        return;
      }
      setCurrentPatient(patient);
      setSelectedAppointment(appt);
      setShowResidentIntakeModal(true);
    } catch (error) {
      toast.error("Error al cargar datos del paciente");
    }
  };

  const handleOpenResidentClinical = async (appt: Appointment) => {
    if (appt.consultationType !== 'Nueva') {
      toast.error("La ficha clínica del residente solo aplica a consultas nuevas.");
      return;
    }
    try {
      const patient = await getPatientByDPI(appt.patientId);
      if (!patient) {
        toast.error("No se encontró el paciente");
        return;
      }
      setResidentClinicalAppointment(appt);
      setResidentClinicalPatient(patient);
      setShowResidentClinicalModal(true);
    } catch (error) {
      toast.error("Error al cargar datos del paciente");
    }
  };

  const handleOpenResidentMedications = async (appt: Appointment) => {
    try {
      const patient = await getPatientByDPI(appt.patientId);
      if (!patient) {
        toast.error('No se encontró el paciente.');
        return;
      }
      setResidentMedicationPatient(patient);
    } catch (error) {
      toast.error('No se pudieron cargar los medicamentos del paciente.');
    }
  };

  const handleResidentClinicalSaved = (updates: Partial<Appointment>) => {
    if (!residentClinicalAppointment?.id) return;
    const updateList = (list: Appointment[]) =>
      list.map(a => a.id === residentClinicalAppointment.id ? { ...a, ...updates } : a);
    setResidentAppointments(prev => updateList(prev));
    setTodaysAppointments(prev => updateList(prev));
  };

  const handleAttendPatient = async (appt: Appointment) => {
    try {
      const patient = await getPatientByDPI(appt.patientId);
      if (!patient) { toast.error("Paciente no encontrado"); return; }

      let consultation: Consultation | null = null;

      // Primero buscar la consulta ligada a esta cita.
      if (appt.id) {
        const byAppointmentSnap = await getDocs(query(
          collection(db, 'consultations'),
          where('appointmentId', '==', appt.id),
          limit(20),
        ));
        const appointmentConsultations = byAppointmentSnap.docs
          .map(d => ({ id: d.id, ...d.data() } as Consultation))
          .filter(c => c.status === 'finished' || c.status === 'delivered')
          .sort((a, b) => (b.date || 0) - (a.date || 0));
        consultation = appointmentConsultations[0] || null;
      }

      // Respaldo: última consulta finalizada del paciente.
      if (!consultation) {
        const q = query(
          collection(db, 'consultations'),
          where('patientId', '==', patient.id),
          where('status', '==', 'finished'),
          orderBy('date', 'desc'),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          consultation = { id: snap.docs[0].id, ...snap.docs[0].data() } as Consultation;
        }
      }

      if (!consultation) { toast.error("No hay consultas finalizadas para este paciente"); return; }

      setPostConsultationPatient(patient);
      setPostConsultationData(consultation);
      setPostConsultationAppointment(appt);
      setActiveView('post_consultation');
    } catch (e) {
      console.error('Error loading post-consultation data:', e);
      toast.error("Error al cargar datos");
    }
  };

  // Control de tiempo: recepción marca ingreso del paciente
  const handleMarkPatientEntered = async (appt: Appointment) => {
    try {
      await appointmentService.markPatientEntered(appt.id!, user.uid);
      updateAppointmentLocal(appt.id!, { checkedInAt: Date.now(), checkedInBy: user.uid } as any);
      toast.success(`Paciente ${appt.patientName} ingresó. Tiempo de consulta iniciado.`);
    } catch (e) {
      console.error('Error marking patient entered:', e);
      toast.error('Error al marcar ingreso');
    }
  };

  const handlePrintFromAsistente = async (type: 'prescription' | 'labs' | 'medical_note') => {
    if (!postConsultationData || !postConsultationPatient) return;
    try {
      const doctorProfile = allUsers.find(u => u.uid === postConsultationData.doctorId) || user;
      const generators = {
        prescription: () => import('../services/pdfService').then(m => m.generatePrescriptionPDF(postConsultationData, postConsultationPatient, doctorProfile, 'print')),
        labs: () => import('../services/pdfService').then(m => m.generateExamsPDF(postConsultationData, postConsultationPatient, doctorProfile, 'print')),
        medical_note: () => import('../services/pdfService').then(m => m.generateMedicalNotePDF(postConsultationData, postConsultationPatient, doctorProfile, 'print')),
      };
      await generators[type]();
      toast.success(`Imprimiendo ${type === 'prescription' ? 'receta' : type === 'labs' ? 'laboratorios' : 'nota médica'}...`);
    } catch (e) {
      console.error('Error printing:', e);
      toast.error("Error al imprimir");
    }
  };

  const handleScheduleReferral = (specialty: string) => {
    setScheduleReferralSpecialty(specialty);
    setShowScheduleReferralModal(true);
  };

  const hasConsultationTimer = consultationDurationSeconds !== null && consultationRemainingSeconds !== null;
  const countdown = hasConsultationTimer ? formatCountdown(consultationRemainingSeconds!) : null;

  // Control de tiempo: tiempo transcurrido desde ingreso del paciente (marca recepción)
  const currentAppt = todaysAppointments.find(a => a.id === currentAppointmentId) || selectedAppointment;
  const checkedInAt = (currentAppt as any)?.checkedInAt as number | undefined;
  const checkedOutAt = (currentAppt as any)?.checkedOutAt as number | undefined;
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Contador ascendente: actualiza cada segundo cuando checkedInAt existe y aún no hay checkedOutAt
  useEffect(() => {
    if (!checkedInAt) { setElapsedSeconds(0); return; }
    const end = checkedOutAt || Date.now();
    setElapsedSeconds(Math.max(0, Math.floor((end - checkedInAt) / 1000)));
    if (checkedOutAt) return; // ya salió, no seguir contando
    const intervalId = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - checkedInAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [checkedInAt, checkedOutAt]);

  // Duración estimada en segundos (solo informativa para el doctor)
  const estimatedSeconds = consultationDurationSeconds || 0;
  const elapsedDisplay = formatCountdown(elapsedSeconds);

  const agendaPagination = {
    currentPage: agendaPage,
    totalPages,
    hasNext: agendaPage < totalPages,
    onPrev: () => setAgendaPage(p => Math.max(1, p - 1)),
    onNext: () => setAgendaPage(p => (p < totalPages ? p + 1 : p))
  };

  const loadPatientsList = async (term?: string, targetPage: number = 1) => {
    const search = (term ?? patientSearchTerm).trim();
    setPatientListLoading(true);
    try {
      if (search) {
        const results = await patientService.search(search);
        setPatientList(results);
        setHasMorePatients(false);
        setPatientPage(1);
      } else {
        // Pagination logic
        let startDoc = null;
        if (targetPage > 1) {
          startDoc = patientLastDocs[targetPage - 1];
          if (!startDoc) {
            targetPage = 1;
          }
        }

        const { patients, lastDoc: newLastDoc, hasMore } = await patientService.getPaginated(20, startDoc);
        setPatientList(patients);
        setHasMorePatients(hasMore);
        setPatientPage(targetPage);

        if (newLastDoc) {
          setPatientLastDocs(prev => ({ ...prev, [targetPage]: newLastDoc }));
        }
      }
    } catch (error) {
      console.error(error);
      toast.error("Error al cargar pacientes");
    } finally {
      setPatientListLoading(false);
    }
  };

  const handlePatientSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadPatientsList(undefined, 1);
  };

  const handleClearPatientSearch = async () => {
    setPatientSearchTerm('');
    await loadPatientsList('', 1);
  };

  const handleNextPage = () => {
    if (hasMorePatients && !patientListLoading) {
      loadPatientsList(undefined, patientPage + 1);
    }
  };

  const handlePrevPage = () => {
    if (patientPage > 1 && !patientListLoading) {
      loadPatientsList(undefined, patientPage - 1);
    }
  };

  const handleCreatePatientClick = () => {
    setSelectedPatient(null);
    setShowPatientModal(true);
  };

  const handlePatientSavedFromModal = (newPatient: Patient) => {
    // Mostrar directamente al paciente nuevo en la lista para confirmación visual inmediata
    setPatientSearchTerm(newPatient.fullName);
    setPatientList([newPatient]);
    setHasMorePatients(false);
    setPatientPage(1);
    toast.success("Paciente creado exitosamente");
  };

  const handleSelectPatient = (patient: Patient) => {
    setSelectedPatient(patient);
    setActiveView('patient_detail');
  };

  const handlePatientSaved = (updated: Patient) => {
    setSelectedPatient(updated);
    setPatientList(prev => prev.map(p => (p.id === updated.id ? updated : p)));
  };

  // --- Callbacks memoizados para evitar re-renders innecesarios en hijos ---
  const handleOpenAppointmentDetails = useCallback((appt: Appointment) => {
    setSelectedAppointment(appt);
    setShowAppointmentDetailsModal(true);
  }, []);

  const handleCloseAppointmentDetails = useCallback(() => {
    setShowAppointmentDetailsModal(false);
    setSelectedAppointment(null);
  }, []);

  const handleViewConsultationSummary = useCallback(async (appt: Appointment) => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const q = query(
      collection(db, 'consultations'),
      where('patientId', '==', appt.patientId),
      where('status', 'in', ['finished', 'delivered']),
      where('date', '>=', startOfDay.getTime())
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const doc = snap.docs[0];
      goToDetail({ id: doc.id, ...doc.data() } as Consultation);
    } else {
      toast.error("No se encontró el detalle de la consulta de hoy");
    }
  }, [db, goToDetail]);

  const handleClearDateFilter = useCallback(() => setAgendaDateFilter(''), []);

  // Transferencia inmediata (S1-S4 + T3-T6) — compartida entre botón flotante y modal de cita
  const immediateTransfer = useImmediateTransfer({
    currentUser: user,
    onTransferred: (id, deadline, specialty) => {
      updateAppointmentLocal(id, { immediateTransfer: true, immediateTransferDeadline: deadline, immediateTransferSpecialty: specialty });
    },
  });

  const updateAppointmentLocal = useCallback((id: string, updates: Partial<Appointment>) => {
    const patch = (list: Appointment[]) => list.map(a => (a.id === id ? { ...a, ...updates } : a));
    setTodaysAppointments(patch);
    setResidentAppointments(patch);
    setSearchAppointments(prev => (prev ? patch(prev) : prev));
    setSelectedAppointment(prev => (prev?.id === id ? { ...prev, ...updates } : prev));
  }, []);

  const handleConfirmPhone = useCallback(async (id: string, method: string) => {
    const loadingToast = toast.loading("Confirmando...");
    try {
      await appointmentService.confirmByPhone(id, user.uid, method);
      toast.success("Cita confirmada", { id: loadingToast });
      updateAppointmentLocal(id, { status: 'confirmed_phone' as any, confirmedBy: user.uid, confirmationMethod: method as any });
      setShowAppointmentDetailsModal(false);
    } catch (e: any) {
      console.error(e);
      toast.error("Error al confirmar cita", { id: loadingToast });
    }
  }, [user.uid, updateAppointmentLocal]);

  const handleRegisterPayment = useCallback(async (id: string, receipt: string, amount: number) => {
    const loadingToast = toast.loading("Registrando pago...");
    try {
      await appointmentService.registerPayment(id, user.uid, receipt, amount);
      toast.success("Pago registrado", { id: loadingToast });
      updateAppointmentLocal(id, { status: 'paid_checked_in' as any, paymentReceipt: receipt, paymentAmount: amount });
      setShowAppointmentDetailsModal(false);
    } catch (e: any) {
      console.error(e);
      toast.error("Error al registrar pago", { id: loadingToast });
    }
  }, [user.uid, updateAppointmentLocal]);

  const handleCancelAppointment = useCallback(async (id: string, reason: string) => {
    const loadingToast = toast.loading("Cancelando...");
    try {
      await Promise.race([
        (async () => {
          if (reason === 'no_show_internal') {
            await appointmentService.markNoShow(id);
          } else {
            await appointmentService.cancelAppointment(id, reason);
          }
        })(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout-Firebase')), 5000))
      ]);
      const newStatus = reason === 'no_show_internal' ? 'no_show' : 'cancelled';
      updateAppointmentLocal(id, { status: newStatus as any });
      toast.success(reason === 'no_show_internal' ? "Marcada como no se presentó" : "Cita cancelada", { id: loadingToast });
      setShowAppointmentDetailsModal(false);
    } catch (e: any) {
      console.error(e);
      const errMsg = e?.message || '';
      toast.error(errMsg.includes('Quota') || errMsg.includes('Timeout') ? "Error: Cuota excedida o red lenta." : "Error al cancelar cita", { id: loadingToast });
    }
  }, [updateAppointmentLocal]);

  const handleUpdateAppointment = useCallback(async (id: string, updates: any) => {
    try {
      await appointmentService.updateAppointment(id, updates, {
        editorId: user.uid,
        editorName: user.name,
      });
      updateAppointmentLocal(id, updates);
      toast.success("Cita actualizada");
      setShowAppointmentDetailsModal(false);
    } catch (error) {
      console.error("Error al actualizar cita", error);
      toast.error("No se pudieron guardar los cambios de la cita. Verifique permisos.");
    }
  }, [user.uid, user.name, updateAppointmentLocal]);

  const handleCloseCreateModal = useCallback(() => {
    setShowCreateAppointmentModal(false);
    setPreSelectedPatientId(null);
  }, []);

  const isActiveConsultation = Boolean(currentPatient) && activeView === 'dashboard';

  return (
    <MainLayout
      user={user}
      onLogout={onLogout}
      activeView={activeView === 'history_detail' ? 'history' : activeView === 'patient_detail' ? 'patients' : activeView === 'post_consultation' ? 'dashboard' : activeView}
      onViewChange={setActiveView}
      allowDoctorSelfManage={allowDoctorSelfManage}
      currentTitle={
        (currentPatient && activeView === 'dashboard') ? currentPatient.fullName :
          activeView === 'history_detail' ? `Expediente: ${selectedHistoryConsultation?.patientName}` :
            activeView === 'patient_detail' ? `Paciente: ${selectedPatient?.fullName}` :
              activeView === 'accounting' ? 'Cuadre de Caja' :
                undefined
      }
    >
      <div className={isActiveConsultation ? 'p-1 lg:p-2' : 'p-4 lg:p-8'} ref={topRef}>
        {activeView === 'settings' ? (
          <UserProfileSettings user={user} />
        ) : activeView === 'accounting' && isCashier ? (
          <AccountingDashboard />
        ) : activeView === 'admin' && isAdmin ? (
          <AdminPanel user={user} />
        ) : activeView === 'study_results' && (isAdmin || isReceptionist) ? (
          <StudyResultsQueue user={user} />
        ) : activeView === 'medicine_normalization' && (isResident || isAdmin) ? (
          <MedicineNormalizationPage currentUser={user} />
        ) : activeView === 'my_schedule' && isDoctor && allowDoctorSelfManage ? (
          <DoctorScheduleAdmin currentUser={user} fixedDoctorId={user.uid} />
        ) : activeView === 'history' ? (
          isAdmin
            ? <AdminHistoryTabs user={user} onSelectConsultation={goToDetail} />
            : <HistoryList user={user} onSelectConsultation={goToDetail} />
        ) : activeView === 'amiguis_history' && isAsistente ? (
          <AmiguisHistoryList currentUser={user} assistantId={user.uid} />
        ) : activeView === 'history_detail' && selectedHistoryConsultation ? (
          <ConsultationDetail
            consultation={selectedHistoryConsultation}
            patient={historyPatient}
            receptionistName={receptionistName}
            user={user}
            onBack={() => setActiveView('history')}
            onPrint={handlePrintDoc}
            onDeliver={attemptFinalizeDelivery}
            isSaving={isSaving}
            onUpdate={(updated) => setSelectedHistoryConsultation(updated)}
          />
        ) : activeView === 'patients' ? (
          <>
            <PatientListView
              searchTerm={patientSearchTerm}
              onSearchTermChange={setPatientSearchTerm}
              onSearchSubmit={handlePatientSearchSubmit}
              onClearSearch={handleClearPatientSearch}
              patients={patientList}
              loading={patientListLoading}
              onSelectPatient={handleSelectPatient}
              onCreatePatient={canCreatePatient ? handleCreatePatientClick : undefined}
              onNextPage={handleNextPage}
              onPrevPage={handlePrevPage}
              hasMore={hasMorePatients}
              page={patientPage}
              isFirstPage={patientPage === 1}
            />
            {canCreatePatient && (
              <PatientModal
                isOpen={showPatientModal}
                onClose={() => setShowPatientModal(false)}
                currentUser={user}
                onSaved={handlePatientSavedFromModal}
              />
            )}
          </>
        ) : activeView === 'patient_detail' && selectedPatient ? (
          <PatientDetailView
            patient={selectedPatient}
            currentUser={user}
            onBack={() => setActiveView('patients')}
            onPatientUpdated={handlePatientSaved}
          />
        ) : activeView === 'post_consultation' && postConsultationPatient && postConsultationData && postConsultationAppointment ? (
          <>
            <PostConsultationView
              key={postConsultationAppointment.id || 'amiguis-session'}
              patient={postConsultationPatient}
              consultation={postConsultationData}
              appointment={postConsultationAppointment}
              currentUser={user}
              allUsers={allUsers}
              onBack={() => {
                setActiveView('dashboard');
                setPostConsultationPatient(null);
                setPostConsultationData(null);
                setPostConsultationAppointment(null);
              }}
              onFinished={() => {
                if (postConsultationAppointment?.id) {
                  setTodaysAppointments(prev => prev.map(appt =>
                    appt.id === postConsultationAppointment.id
                      ? { ...appt, amiguisFinalizedAt: Date.now(), amiguisFinalizedBy: user.uid }
                      : appt
                  ));
                }
                setActiveView('dashboard');
                setPostConsultationPatient(null);
                setPostConsultationData(null);
                setPostConsultationAppointment(null);
              }}
              onScheduleReferral={handleScheduleReferral}
              onPrint={handlePrintFromAsistente}
            />
            <ScheduleReferralModal
              isOpen={showScheduleReferralModal}
              specialty={scheduleReferralSpecialty}
              patient={postConsultationPatient}
              currentUser={user}
              onClose={() => setShowScheduleReferralModal(false)}
              onScheduled={() => { toast.success('Cita agendada'); }}
            />
          </>
        ) : currentPatient ? (
          /* --- WIZARD DE CONSULTA ACTIVA --- */
          <div className="max-w-none">
            {step === 1 && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 mb-6 relative overflow-hidden">
              {isForeignPatient(currentPatient) && (
                <div className="absolute top-0 left-0 w-full bg-amber-400 text-amber-900 px-4 py-1 text-center text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2">
                  <AlertTriangle className="w-3 h-3" /> Atención: Paciente Foráneo
                </div>
              )}

              {/* Guía de colores por especialidad (informativa) */}
              <div className="pt-4 mb-5">
                <button
                  type="button"
                  onClick={() => setShowSpecialtyLegend(v => !v)}
                  aria-expanded={showSpecialtyLegend}
                  className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition-colors"
                >
                  <Palette className="w-5 h-5 text-slate-500" />
                  Guía de colores por especialidad
                  <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${showSpecialtyLegend ? 'rotate-180' : ''}`} />
                </button>

                {showSpecialtyLegend && (
                  <div className="mt-4 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                    <p className="mb-4 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                      Especialidades
                    </p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {specialtyLegendNames.map(name => {
                        const tokens = getSpecialtyColor(name);
                        return (
                          <div
                            key={name}
                            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${tokens.bg} ${tokens.border}`}
                          >
                            <span className={`h-5 w-5 shrink-0 rounded-md ring-2 ring-white shadow-sm ${tokens.accent}`} aria-hidden="true" />
                            <span className="truncate text-sm font-bold text-slate-800">{name}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-6">
                <div className="w-16 h-16 bg-slate-900 text-white rounded-full flex items-center justify-center text-2xl font-bold">
                  {currentPatient.fullName.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-bold text-slate-900">{currentPatient.fullName}</h2>
                    {currentModality === 'Virtual' ? (
                      <span className="px-3 py-1 bg-purple-100 text-purple-700 text-xs font-bold rounded-full flex items-center gap-1 border border-purple-200">
                        <Video className="w-3 h-3" /> Virtual
                      </span>
                    ) : (
                      <span className="px-3 py-1 bg-blue-100 text-blue-700 text-xs font-bold rounded-full flex items-center gap-1 border border-blue-200">
                        <Users className="w-3 h-3" /> Presencial
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 font-mono text-sm">{currentPatient.billingCode}</p>
                  {currentConsultationType === 'Reconsulta' ? (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                        <History className="w-3.5 h-3.5" /> Diagnósticos anteriores
                      </p>
                      {previousDiagnoses.length === 0 ? (
                        <p className="mt-1 text-sm text-slate-500">Sin diagnósticos anteriores registrados.</p>
                      ) : (
                        <div className="mt-2 grid max-h-40 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                          {previousDiagnoses.map(diagnosisItem => (
                            <div key={diagnosisItem.id || String(diagnosisItem.date)} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                                {new Date(diagnosisItem.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'medium' })}
                              </p>
                              <p className="mt-0.5 whitespace-pre-line text-sm font-semibold text-slate-800">{diagnosisItem.diagnosis}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (() => {
                    const appt = todaysAppointments.find(a => a.id === currentAppointmentId) || selectedAppointment;
                    const motive = (appt as any)?.residentReasonForConsultation || appt?.reasonForConsultation;
                    if (!motive) return null;
                    return (
                      <div className="mt-3 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-brand-700">Motivo de consulta</p>
                        <p className="mt-0.5 text-base font-semibold text-slate-800">{motive}</p>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* CONTADOR DE TIEMPO: ascendente desde ingreso del paciente (marca recepción) */}
              {checkedInAt && (
                <div className="mt-5">
                  <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 px-4 py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/30">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-emerald-700">
                          Tiempo de consulta
                        </p>
                        <p className="text-sm text-slate-600">
                          Ingreso:{' '}
                          <span className="font-semibold text-slate-900">
                            {new Date(checkedInAt).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {consultationDurationLabel && (
                            <> · Estimado: <span className="font-semibold text-slate-900">{consultationDurationLabel}</span></>
                          )}
                          {checkedOutAt && <span className="text-emerald-600 font-semibold ml-1">✓ Salida registrada</span>}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold text-emerald-600 uppercase">Transcurrido</p>
                      <div className="font-mono text-2xl lg:text-3xl font-bold text-emerald-700 tabular-nums">
                        {elapsedDisplay.hours}:{elapsedDisplay.minutes}:{elapsedDisplay.seconds}
                      </div>
                    </div>
                  </div>
                </div>
              )}

            </motion.div>
            )}

            {step === 1 && (
              <ConsultationVitalsCard
                appointment={todaysAppointments.find(a => a.id === currentAppointmentId) || selectedAppointment}
                consultationId={currentConsultationId}
                specialty={(todaysAppointments.find(a => a.id === currentAppointmentId) || selectedAppointment)?.reasonForConsultation}
                enabled={ENABLE_NURSE_RESIDENT_FLOW}
              />
            )}

            {step === 1 && importantNoticesList.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 mb-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-sm">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">
                        Avisos importantes de consultas anteriores
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {importantNoticesList.filter(item => {
                          const seenBy = (item as any).importantNoticesSeenBy as string[] | undefined;
                          return !(seenBy || []).includes(user.uid);
                        }).length} sin revisar de {importantNoticesList.length}
                      </p>
                    </div>
                  </div>
                  {hasUnseenImportantNotices && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Debe revisar todos los avisos antes de finalizar
                    </span>
                  )}
                </div>

                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {importantNoticesList.map(item => {
                    const seenBy = (item as any).importantNoticesSeenBy as string[] | undefined;
                    const isSeen = (seenBy || []).includes(user.uid);
                    const dateLabel = new Date(item.date).toLocaleString('es-GT', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                      timeZone: 'America/Guatemala'
                    });
                    return (
                      <div
                        key={item.id}
                        className={`relative overflow-hidden rounded-2xl border p-4 transition-all ${
                          isSeen
                            ? 'border-slate-200 bg-slate-50/60'
                            : 'border-amber-300 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 shadow-sm ring-1 ring-amber-200/60'
                        }`}
                      >
                        {!isSeen && (
                          <span className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-gradient-to-b from-amber-400 to-rose-500" aria-hidden="true" />
                        )}
                        <div className="flex items-start justify-between gap-3 pl-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${isSeen ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'}`} />
                            <p className={`text-xs font-semibold truncate ${isSeen ? 'text-slate-500' : 'text-slate-700'}`}>
                              {dateLabel} · <span className="font-medium">{item.doctorName || 'Médico desconocido'}</span>
                            </p>
                          </div>
                          {isSeen ? (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                              <CheckCircle className="w-3 h-3" /> Visto
                            </span>
                          ) : (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-white/90 border border-rose-200 px-2 py-0.5 rounded-full">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" /> Nuevo
                            </span>
                          )}
                        </div>
                        <p className={`mt-2 pl-2 text-sm whitespace-pre-line leading-relaxed ${isSeen ? 'text-slate-600' : 'text-slate-800'}`}>
                          {item.importantNotices}
                        </p>
                        {!isSeen && (
                          <div className="mt-3 pl-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleMarkImportantNoticeSeen(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 shadow-sm transition-all active:scale-95"
                            >
                              <CheckCircle className="w-3.5 h-3.5" /> Marcar como visto
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* CUADERNO DEL PACIENTE — colapsable */}
            {step === 1 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="mb-6"
            >
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsCuadernoExpanded(v => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between bg-slate-50 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Book className="w-5 h-5 text-brand-600" />
                    <span className="text-sm font-bold text-slate-800">Cuaderno del Paciente</span>
                  </div>
                  <motion.div
                    animate={{ rotate: isCuadernoExpanded ? 180 : 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                    className="text-slate-400"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </motion.div>
                </button>

                <AnimatePresence initial={false}>
                  {isCuadernoExpanded && (
                    <motion.div
                      key="cuaderno-content"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 pb-4 pt-2">
                        <Cuaderno patient={currentPatient} currentUser={user} showHeader={false} />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
            )}

            {/* BOTÓN FLOTANTE: Cerrar Consulta — visible en todas las etapas (P1) */}
            <div className="fixed top-24 right-6 z-40 flex flex-col items-end gap-3">
              {/* S1: Transferencia inmediata (solo médico durante la consulta) */}
              {isDoctor && currentPatient && (
                <ImmediateTransferButton
                  transferred={!!selectedAppointment?.immediateTransfer}
                  loading={immediateTransfer.loading}
                  size="md"
                  onTransfer={() => {
                    const appt = todaysAppointments.find(a => a.id === currentAppointmentId) || selectedAppointment;
                    if (appt) immediateTransfer.triggerTransfer(appt, () => {});
                  }}
                />
              )}
              <button
                type="button"
                onClick={() => {
                  focusConfirmationsOnFinalizeRef.current = true;
                  setStep(4);
                  setFinalizeNavigationRequest(request => request + 1);
                }}
                className="flex items-center gap-2 px-5 py-3 bg-red-600 text-white rounded-2xl shadow-2xl hover:bg-red-700 transition-all hover:scale-105"
              >
                <X className="w-5 h-5" />
                <span className="text-sm font-bold">Cerrar Consulta</span>
              </button>
            </div>

            <FormProvider {...methods}>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-white rounded-3xl shadow-xl border border-slate-200 p-4 lg:p-8">
                {step === 1 && <StepDiagnosis patient={currentPatient} currentUser={user} currentConsultationId={currentConsultationId || undefined} />}
                {step === 2 && (
                  <StepPrescription currentUser={user} patientId={currentPatient.id} currentConsultationId={currentConsultationId || undefined} consultationType={currentConsultationType} />
                )}
                {step === 3 && (
                  <StepExams
                    userSpecialties={user.specialties || (user.specialty ? [user.specialty] : [])}
                    patient={currentPatient}
                    appointmentType={currentConsultationType}
                    currentConsultationId={currentConsultationId || undefined}
                  />
                )}
                {step === 4 && (
                  <StepFinalize
                    currentUser={user}
                    patientId={currentPatient.id}
                    currentConsultationId={currentConsultationId!}
                    hasUnseenImportantNotices={hasUnseenImportantNotices}
                    isSaving={isSaving}
                    requireFollowUp={true}
                    onGoToStep={(s, fieldId) => goToStep(s, fieldId)}
                    onFinish={(unreviewedLabKeys) => methods.handleSubmit(async (d) => {
                      if (hasIncompleteOrders) {
                        toast.error('Complete todos los campos de las órdenes antes de finalizar.');
                        return;
                      }
                      setIsSaving(true);
                      try {
                        const consultationRef = doc(db, 'consultations', currentConsultationId!);
                        const raw = d as any;
                        const specialtyFormId = raw.specialtyFormId as string | undefined;
                        const rawSpecialtyData = (raw.specialtyData || {}) as Record<string, any>;
                        let filteredSpecialtyData: Record<string, any> = rawSpecialtyData;
                        let specialtyFormName: string | undefined = raw.specialtyFormName;
                        if (specialtyFormId) {
                          try {
                            const forms = await specialtyFormsService.getAll();
                            const activeForm = forms.find(f => f.id === specialtyFormId);
                            if (activeForm) {
                              const allowedIds = activeForm.sections.flatMap(section => section.fields.map(field => field.id));
                              const next: Record<string, any> = {};
                              for (const id of allowedIds) { const value = rawSpecialtyData[id]; next[id] = value ?? null; }
                              filteredSpecialtyData = next;
                              specialtyFormName = activeForm.name;
                            }
                          } catch (err) { console.error("Error cargando fichas para filtrar specialtyData", err); }
                        }
                        const { specialtyData, ...rest } = raw;
                        let finalNoPrescriptionReasonCategory = null;
                        if (rest.noPrescriptionReasonText?.trim() && (!rest.prescription || rest.prescription.length === 0)) {
                          try {
                            const { classifyNoPrescriptionReason } = await import('../services/geminiService.ts');
                            finalNoPrescriptionReasonCategory = await classifyNoPrescriptionReason(rest.noPrescriptionReasonText);
                          } catch (e) { finalNoPrescriptionReasonCategory = "Otra razón no clasificada"; }
                        } else { rest.noPrescriptionReasonText = null; }
                        const groups: PrescriptionGroup[] = rest.prescriptionGroups || [];
                        const allItems: PrescriptionItem[] = [];
                        groups.forEach(g => { if (g.items) allItems.push(...g.items); });
                        rest.prescription = allItems;
                        const finishedData: any = {
                          status: 'finished' as const, ...rest,
                          finishedAt: Date.now(),
                          noPrescriptionReasonCategory: finalNoPrescriptionReasonCategory,
                          specialtyFormId: specialtyFormId || null, specialtyFormName: specialtyFormName || null,
                          specialtyData: filteredSpecialtyData || {},
                          unreviewedLabExamsAcknowledged: unreviewedLabKeys,
                          printedDocs: { prescription: false, labs: false, report: false, resonanceOrders: false, eegOrders: false, medicalNote: false },
                          epilepsyType: raw.epilepsyType || null,
                          epilepsyEtiologies: raw.epilepsyEtiologies || [],
                          epilepsyCrisisTypes: raw.epilepsyCrisisTypes || [],
                        };
                        if (Array.isArray(finishedData.prescription) && finishedData.prescription.length > 0) {
                          finishedData.prescriptionNumber = await generateUniquePrescriptionNumber();
                        } else { finishedData.prescriptionNumber = null; }
                        Object.keys(finishedData).forEach(key => { if (finishedData[key] === undefined) finishedData[key] = null; });
                        await updateDoc(consultationRef, finishedData);
                        try {
                          const { createPrescriptionReviewsForConsultation } = await import('../services/prescriptionReviewService');
                          await createPrescriptionReviewsForConsultation({ ...finishedData, id: currentConsultationId } as any);
                        } catch (reviewError) { console.warn('Could not create prescription reviews:', reviewError); }
                        if (currentAppointmentId) {
                          try {
                            await appointmentService.completeAppointment(currentAppointmentId);
                            // El doctor detiene el tiempo al finalizar la consulta
                            await appointmentService.stopTimeByDoctor(currentAppointmentId, user.uid);
                            const nowOut = Date.now();
                            setTodaysAppointments(prev => prev.map(a => a.id === currentAppointmentId ? {
                              ...a,
                              status: 'completed',
                              checkedOutAt: nowOut,
                              checkedOutBy: user.uid,
                              autoCheckedOut: false,
                              timeCounted: true,
                              countTimeDecision: 'manual_yes',
                              countTimeDecidedBy: user.uid,
                              countTimeDecidedAt: nowOut,
                            } as any : a));
                          }
                          catch (err) { console.error("Error al marcar cita como completada", err); }
                        }
                        const notificationPayload = { ...finishedData, patientName: currentPatient!.fullName, id: currentConsultationId } as Consultation;
                        await notifyConsultationFinished(notificationPayload, user.name);
                        // Notify asistente assigned to patient
                        if (currentPatient?.assignedAsistenteId) {
                          try { await notifyAsistenteConsultationFinished(notificationPayload, user.name, currentPatient.assignedAsistenteId); } catch (e) { console.warn('Could not notify asistente:', e); }
                        }
                        try {
                          if (finishedData.followUpRequired && finishedData.followUpDays && finishedData.followUpEstimatedDate) {
                            await notifyReceptionFollowUp({ ...notificationPayload, followUpRequired: true } as Consultation, user.name, finishedData.followUpDays, new Date(finishedData.followUpEstimatedDate));
                          } else {
                            const textSources: string[] = [];
                            if (finishedData.diagnosis) textSources.push(finishedData.diagnosis);
                            if (finishedData.followUpText) textSources.push(finishedData.followUpText);
                            if (finishedData.prescriptionNotes) textSources.push(finishedData.prescriptionNotes);
                            if (finishedData.followUpRequestText) textSources.push(finishedData.followUpRequestText);
                            const combinedText = textSources.join('\n\n');
                            if (combinedText.trim().length > 0) {
                              const { analyzeFollowUpIntent } = await import('../services/geminiService.ts');
                              const analysis = await analyzeFollowUpIntent(combinedText);
                              if (analysis.hasFollowUp && analysis.days && analysis.days > 0) {
                                const baseDate = new Date(finishedData.date || Date.now());
                                const followUpDate = new Date(baseDate.getTime() + analysis.days * 24 * 60 * 60 * 1000);
                                await notifyReceptionFollowUp({ ...notificationPayload, followUpRequired: true } as Consultation, user.name, analysis.days, followUpDate);
                              }
                            }
                          }
                        } catch (aiError) { console.error("Follow-up analysis error", aiError); }
                        setLastFinishedConsultation({ ...finishedData, patientName: currentPatient!.fullName } as Consultation);
                        setLastFinishedPatient(currentPatient);
                        setCurrentPatient(null); setCurrentConsultationType(undefined); setCurrentModality(undefined);
                        setCurrentAppointmentId(null); setCurrentAppointmentDate(null); setStep(0); methods.reset(); setShowSuccessModal(true);
                      } catch (e) {
                        console.error("Error CRÍTICO al guardar consulta:", e);
                        if (e && typeof e === 'object' && 'code' in e) toast.error(`Error de base de datos: ${(e as any).code}`);
                        else if (e instanceof Error) toast.error(`Error: ${e.message}`);
                        else toast.error("Error al guardar (revise consola).");
                      } finally { setIsSaving(false); }
                    })()}
                  />
                )}

                {/* Navegación */}
                {nextDisabled && (
                  <p className="mb-3 text-xs font-bold text-red-600">
                    {step === 2 && isFollowUpMissing && 'Debe completar la reconsulta para continuar.'}
                  </p>
                )}
                <div className="mt-4 flex justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button onClick={() => {
                      setCurrentPatient(null);
                      setCurrentConsultationType(undefined);
                      setCurrentModality(undefined);
                    }} className="px-6 py-2 border rounded-xl font-bold hover:bg-slate-50 transition">Cancelar / Salir</button>
                    {/* Tarea 3: Botón de retroceso entre pasos */}
                    {step > 1 && (
                      <button
                        onClick={() => goToStep(step - 1)}
                        className="px-6 py-2 border border-slate-300 text-slate-700 rounded-xl font-bold hover:bg-slate-100 transition flex items-center gap-2"
                      >
                        ← Anterior
                      </button>
                    )}
                  </div>
                  {step === 1 && (
                    <button
                      onClick={() => setStep(2)}
                      disabled={isClinicalSummaryMissing}
                      className="px-8 py-3 bg-brand-600 text-white rounded-xl font-bold text-lg hover:bg-brand-700 shadow-lg transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Siguiente →
                    </button>
                  )}
                  {step === 2 && (
                    <button
                      onClick={methods.handleSubmit(async (d) => {
                        setIsSaving(true);
                        try {
                          const consultationRef = doc(db, 'consultations', currentConsultationId!);
                          const raw = d as any;
                          const { specialtyData, ...rest } = raw;
                          const groups: PrescriptionGroup[] = rest.prescriptionGroups || [];
                          const allItems: PrescriptionItem[] = [];
                          groups.forEach(g => { if (g.items) allItems.push(...g.items); });
                          rest.prescription = allItems;
                          const dataToSave: any = {
                            ...rest,
                            specialtyFormId: rest.specialtyFormId || null,
                            specialtyFormName: rest.specialtyFormName || null,
                            specialtyData: rest.specialtyData || {},
                          };
                          if (Array.isArray(dataToSave.prescription) && dataToSave.prescription.length > 0) {
                            dataToSave.prescriptionNumber = await generateUniquePrescriptionNumber();
                          } else { dataToSave.prescriptionNumber = null; }
                          Object.keys(dataToSave).forEach(key => { if (dataToSave[key] === undefined) dataToSave[key] = null; });
                          await updateDoc(consultationRef, dataToSave);
                          setStep(3);
                        } catch (e) {
                          console.error("Error al guardar receta:", e);
                          toast.error("Error al guardar. Intente de nuevo.");
                        } finally { setIsSaving(false); }
                      })}
                      disabled={nextDisabled || isSaving}
                      className="px-8 py-3 bg-brand-600 text-white rounded-xl font-bold text-lg hover:bg-brand-700 shadow-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                      {isSaving ? 'Guardando...' : 'Siguiente →'}
                    </button>
                  )}
                  {step === 3 && (
                    <button
                      onClick={() => setStep(4)}
                      className="px-8 py-3 bg-brand-600 text-white rounded-xl font-bold text-lg hover:bg-brand-700 shadow-lg transition-colors flex items-center gap-2"
                    >
                      Siguiente →
                    </button>
                  )}
                </div>
              </motion.div>
            </FormProvider>
          </div>
        ) : (
          /* --- AGENDA DEL DÍA (VISTA UNIFICADA) --- */
          <div className="max-w-[1600px] mx-auto space-y-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden min-h-[600px] flex flex-col"
            >
              {/* HEADER COMÚN */}
              <div className="p-6 border-b flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/30">
                <div className="flex items-center gap-4">
                  <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
                    <CalendarIcon className="w-5 h-5 text-brand-600" />
                    Agenda
                  </h3>

                  {/* SWITCHER DE VISTAS */}
                  <div className="flex bg-slate-100 p-1 rounded-xl">
                    <button
                      onClick={() => setAgendaViewMode('list')}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${agendaViewMode === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      <List className="w-4 h-4" /> Lista
                    </button>
                    <button
                      onClick={() => setAgendaViewMode('calendar')}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${agendaViewMode === 'calendar' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      <LayoutGrid className="w-4 h-4" /> Calendario
                    </button>
                    <button
                      onClick={() => setAgendaViewMode('availability')}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${agendaViewMode === 'availability' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      <Clock className="w-4 h-4" /> Disponibilidad
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {!isDoctor && (
                    <DoctorDayScheduleDropdown />
                  )}
                  {canCreateAppointment && (
                    <button
                      onClick={() => setShowCreateAppointmentModal(true)}
                      className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition shadow-lg w-full md:w-auto justify-center"
                    >
                      <Plus className="w-4 h-4" /> Nueva Cita
                    </button>
                  )}
                </div>
              </div>

              {/* CONTENIDO DE VISTAS */}
              <div className="flex-1 overflow-hidden">
                {agendaViewMode === 'list' ? (
                  <AgendaListView
                    appointments={listAppointments}
                    isLoadingSearch={isLoadingSearch}
                    isLoadingAgenda={isLoadingAgenda}
                    isDoctor={isDoctor}
                    isResident={isResident}
                    isNurse={isNurse}
                    isReceptionist={isReceptionist || isCashier}
                    isAdmin={isAdmin}
                    isAsistente={isAsistente}
                    isSaving={isSaving}
                    onOpenDetails={handleOpenAppointmentDetails}
                    onOpenNurseIntake={handleOpenResidentIntake}
                    onOpenResidentClinical={handleOpenResidentClinical}
                    onOpenResidentMedications={handleOpenResidentMedications}
                    onStartConsultation={handleStartConsultation}
                    onViewSummary={handleViewConsultationSummary}
                    onAttendPatient={isAsistente ? handleAttendPatient : undefined}
                    onMarkPatientEntered={handleMarkPatientEntered}
                    pagination={agendaPagination}
                    searchTerm={agendaSearchTerm}
                    onSearchTermChange={setAgendaSearchTerm}
                    dateFilter={agendaDateFilter}
                    onDateFilterChange={setAgendaDateFilter}
                    onClearDateFilter={handleClearDateFilter}
                    enableNurseResidentFlow={ENABLE_NURSE_RESIDENT_FLOW}
                  />
                ) : agendaViewMode === 'calendar' ? (
                  <div className="h-full p-4">
                    <AppointmentCalendar user={user} />
                  </div>
                ) : (
                  <AvailabilityView currentUser={user} doctors={allDoctors} />
                )}
              </div>
            </motion.div>
          </div>
        )}
      </div>

      {/* MODALES */}
      <CreateAppointmentModal
        isOpen={showCreateAppointmentModal}
        onClose={handleCloseCreateModal}
        onSubmit={handleCreateAppointment}
        patients={allPatients}
        doctors={allDoctors}
        initialDate={new Date()}
        onCreatePatientClick={canCreatePatient ? () => {
          setShowCreateAppointmentModal(false);
          setShowQuickPatientModal(true);
        } : undefined}
        preSelectedPatientId={preSelectedPatientId}
        existingAppointments={todaysAppointments}
        isSaving={isCreatingAppointment}
      />

      <AnimatePresence>
        {showQuickPatientModal && canCreatePatient && (
          <QuickPatientModal
            onClose={() => {
              setShowQuickPatientModal(false);
              setShowCreateAppointmentModal(true);
            }}
            currentUser={user}
            onSuccess={async (newPatientId: React.SetStateAction<string>) => {
              await loadModalData();
              setPreSelectedPatientId(newPatientId);
              setShowQuickPatientModal(false);
              setShowCreateAppointmentModal(true);
              toast.success("Paciente creado y seleccionado");
            }}
          />
        )}
      </AnimatePresence>

      {/* Modales de Éxito y Entrega */}
      <AnimatePresence>
        {showSuccessModal && lastFinishedConsultation && (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[300] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="bg-white rounded-3xl p-8 text-center max-w-sm w-full">
              <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold mb-2">Consulta Finalizada</h3>
              <p className="text-slate-500 mb-6">El expediente se ha guardado correctamente.</p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => lastFinishedConsultation && goToDetail(lastFinishedConsultation)}
                  className="w-full py-3 bg-brand-600 text-white rounded-xl font-bold hover:bg-brand-700 transition flex items-center justify-center gap-2"
                >
                  <FileText className="w-5 h-5" />
                  Ver Detalles / Imprimir
                </button>
                <button
                  onClick={handlePreviewLastPrescription}
                  className="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 transition flex items-center justify-center gap-2"
                >
                  <FileText className="w-5 h-5" />
                  Ver Receta
                </button>
                <button
                  onClick={() => { setShowSuccessModal(false); setLastFinishedConsultation(null); setLastFinishedPatient(null); }}
                  className="w-full py-3 bg-slate-100 text-slate-700 rounded-xl font-bold hover:bg-slate-200 transition"
                >
                  Volver a Agenda
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL DE CALIDAD DE DATOS */}
      <DataQualityReport
        isOpen={showQualityReport}
        onConfirm={() => {
          setShowQualityReport(false);
          const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });
          localStorage.setItem('qualityReport_lastReviewed', today);
          localStorage.setItem('qualityReport_lastReviewedBy', user.email || user.name);
        }}
        currentUser={user}
      />

      <AnimatePresence>
        {showDeliveryOverrideModal && (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[300] flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-[2.5rem] shadow-2xl p-10 w-full max-w-md text-center">
              <div className="w-20 h-20 bg-amber-100 text-amber-600 rounded-3xl flex items-center justify-center mx-auto mb-6 rotate-3 shadow-lg shadow-amber-50">
                <AlertTriangle className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold text-slate-800 leading-tight">Documentos Faltantes</h3>
              <p className="text-slate-500 mt-2 mb-6 font-medium text-sm">Hay documentos pendientes de impresión. Si continúa, debe justificar por qué no se imprimieron.</p>
              <div className="text-left mb-6">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2 block">Razón de No Impresión (Obligatorio)</label>
                <textarea required autoFocus className="w-full p-4 bg-slate-50 border rounded-2xl outline-none resize-none font-medium focus:ring-4 focus:ring-amber-100 border-slate-200 text-sm" rows={3} value={deliveryOverrideReason} onChange={e => setDeliveryOverrideReason(e.target.value)} placeholder="Ej: El paciente solicitó solo digital..." />
              </div>
              <div className="flex gap-4">
                <button type="button" onClick={() => { setShowDeliveryOverrideModal(false); setDeliveryOverrideReason(''); }} className="flex-1 py-4 font-bold text-slate-500 hover:bg-slate-50 rounded-2xl transition-all border border-slate-200">Cancelar</button>
                <button type="button" onClick={() => { if (!deliveryOverrideReason.trim()) { toast.error("Debe ingresar una razón."); return; } finalizeDeliveryProcess(deliveryOverrideReason); }} disabled={isSaving} className="flex-[1.5] py-4 bg-amber-500 text-white font-bold rounded-2xl shadow-xl hover:bg-amber-600 transition-all flex justify-center items-center gap-2 active:scale-95">
                  {isSaving ? <Loader2 className="animate-spin w-5 h-5" /> : <CheckCircle className="w-5 h-5" />} <span>Confirmar Entrega</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AppointmentDetailsModal
        isOpen={showAppointmentDetailsModal}
        onClose={handleCloseAppointmentDetails}
        appointment={selectedAppointment}
        userRole={user.role}
        currentUser={user}
        users={allUsers}
        onConfirmPhone={handleConfirmPhone}
        onRegisterPayment={handleRegisterPayment}
        onCancel={handleCancelAppointment}
        onUpdateAppointment={handleUpdateAppointment}
        // Temporal: no abrir modal de enfermeria desde detalle mientras el flujo este desactivado.
        onOpenResidentIntake={ENABLE_NURSE_RESIDENT_FLOW && user.role === 'nurse' && selectedAppointment
          ? () => handleOpenResidentIntake(selectedAppointment)
          : undefined}
        onImmediateTransfer={(appt) => immediateTransfer.triggerTransfer(appt, () => setShowAppointmentDetailsModal(false))}
      />

      <ImmediateTransferModal
        isOpen={immediateTransfer.showTransferModal}
        patientName={immediateTransfer.pendingTransferAppointment?.patientName || 'el paciente'}
        specialties={Array.from(new Set(allUsers
          .filter(profile => profile.isActive !== false && ['doctor', 'licenciado'].includes(profile.role))
          .flatMap(profile => profile.specialties?.length ? profile.specialties : profile.specialty ? [profile.specialty] : [])
          .map(specialty => specialty.trim())
          .filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'))}
        loading={immediateTransfer.loading}
        onClose={immediateTransfer.closeTransferModal}
        onConfirm={immediateTransfer.confirmTransfer}
      />

      {ENABLE_NURSE_RESIDENT_FLOW && showResidentIntakeModal && currentPatient && (
        <ResidentIntakeModal
          isOpen={showResidentIntakeModal}
          onClose={() => {
            setShowResidentIntakeModal(false);
            setSelectedAppointment(null);
            setCurrentPatient(null);
          }}
          patient={currentPatient}
          appointmentId={selectedAppointment?.id}
          requireVitals={requiresNurseVitals(selectedAppointment?.reasonForConsultation)}
          currentUser={user}
          onSaveComplete={() => {
            toast.success("Evaluación de la enfermera guardada");
          }}
        />
      )}

      {ENABLE_NURSE_RESIDENT_FLOW && showResidentClinicalModal && residentClinicalAppointment && residentClinicalPatient && (
        <ResidentClinicalFormModal
          isOpen={showResidentClinicalModal}
          onClose={() => {
            setShowResidentClinicalModal(false);
            setResidentClinicalAppointment(null);
            setResidentClinicalPatient(null);
          }}
          appointment={residentClinicalAppointment}
          patient={residentClinicalPatient}
          currentUser={user}
          onSaveComplete={handleResidentClinicalSaved}
        />
      )}

      {ENABLE_NURSE_RESIDENT_FLOW && residentMedicationPatient && (
        <ResidentMedicationModal
          isOpen
          onClose={() => setResidentMedicationPatient(null)}
          patient={residentMedicationPatient}
          currentUser={user}
        />
      )}

      <PdfViewerModal
        isOpen={!!pdfModal}
        onClose={() => setPdfModal(null)}
        blobUrl={pdfModal?.blobUrl || ''}
        filename={pdfModal?.filename || ''}
      />
    </MainLayout>
  );
};
