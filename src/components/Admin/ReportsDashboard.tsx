import * as React from 'react';
import { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { Calendar, RefreshCw, Download, UploadCloud, BarChart3, Users, Pill, Stethoscope, FileSpreadsheet, ClipboardList, ShieldCheck, Activity, Clock, ChevronDown, ChevronLeft, ChevronRight, AlertTriangle, AlertCircle, CheckCircle2, Filter, Link2, Unlink, Wand2, Trash2, Check, X, Building2, Loader2, FlaskConical } from 'lucide-react';
import { MedicalSpinner } from '../ui/MedicalSpinner';
import { reportsService, MedicineCatalogItem } from '../../services/reportsService';
import { appointmentService } from '../../services/appointmentService';
import { pharmacySalesService, PharmacySalesReportMeta, PharmacySaleRow } from '../../services/pharmacySalesService';
import { auth } from '../../firebase/config';
import { getAllMedicines, getPathologies, findMoleculeOverlapsFromPrescriptions, MoleculeOverlapReport } from '../../services/inventoryService';
import { performPharmacyMatch, PharmacyMatchResult } from '../../services/pharmacyMatchService';
import { medicineNormalizationService, MedNormalizationRule, DuplicateCluster, detectDuplicateClusters, buildNormalizationMap, normalizeWithMap, buildActiveIngredientMap } from '../../services/medicineNormalizationService';
import { Appointment, Consultation, Patient, PrescriptionItem, UserProfile, DoctorDaySchedule, Medicine, Pathology, AnnualBusinessGoals } from '../../types';
import { gtDateToMs, msToGtDateStr } from '../../utils/gtTimezone';
import { calculatePharmacyFillRate, calculateWeeklyFillRate } from '../../utils/pharmacyFillRate';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ComposedChart, Bar, BarChart, Line, Cell, LabelList } from 'recharts';
import { categorizeDiagnosis, loadAllCache, getRecentSubtypes, CategorizationResult } from '../../utils/diagnosisCategorization';
import { CleanExternalMedicines } from './CleanExternalMedicines';
import { ConsultationGoalsComparison } from './ConsultationGoalsComparison';
import { generateMegaExcel, MegaExportData } from '../../utils/reportExportService';
import { calculatePharmacySalesSummary } from '../../utils/pharmacySalesMetrics';
import { consultationGoalsService } from '../../services/consultationGoalsService';
import { getAllUsers } from '../../services/userService';
import { AnnualConsultationGoals } from '../../types';
import { countClosedTargetConsultations, getClosedConsultations, summarizeClosedConsultations } from '../../utils/consultationSummary';
import { summarizeSpecialtyReports } from '../../utils/reportSpecialtyMetrics';
import { consultationHasDiagnosticExams } from '../../utils/diagnosticExams';
import { getSpecialExamOrderRows, SpecialExamOrderRow } from '../../utils/specialExamOrderReport';
import { goalTone, rateTone, reportToneClasses, REPORT_TONE_STYLES } from '../../utils/reportIndicatorTone';
import { SpecialExamOrdersSummary } from './SpecialExamOrdersSummary';
// @ts-ignore
import ExcelJS from 'exceljs';

type ReportTab = 'overview' | 'quality' | 'clinics' | 'secretary' | 'medicines' | 'doctors' | 'pharmacy';

const getGuatemalaToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });

const getDateRange = (startStr: string, endStr: string) => {
  const start = new Date(gtDateToMs(startStr));
  const end = new Date(gtDateToMs(endStr, true));
  return { start, end };
};

const formatDate = (date: number | Date | undefined) => {
  if (!date) return '—';
  const d = typeof date === 'number' ? new Date(date) : date;
  return d.toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', year: 'numeric', month: 'short', day: 'numeric' });
};

const formatNumber = (value: number) => value.toLocaleString('es-GT');

// --- ESPECIALIDADES OBJETIVO (Los 4 Grandes) ---
const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  scheduled: 'Agendada',
  confirmed_phone: 'Confirmada',
  checked_in: 'En sala / pendiente de pago',
  paid_checked_in: 'Pagada / En sala',
  resident_intake: 'Lista para consulta',
  in_progress: 'En consulta',
  completed: 'Finalizada',
  cancelled: 'Cancelada',
  no_show: 'No se presentó',
};

const APPOINTMENT_AUDIT_PAGE_SIZE = 10;

const CONSULTATION_STATUS_LABELS: Record<string, string> = {
  waiting: 'En espera',
  in_progress: 'En consulta',
  finished: 'Finalizada',
  delivered: 'Entregada',
  abandoned: 'Abandonada',
};

const TARGET_SPECIALTY_KEYWORDS = ['epilepsia', 'parkinson', 'dolor', 'tumor'];
const normalizeSpecialty = (specialty?: string) => (specialty || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim();
const isTargetSpecialty = (specialty?: string) => {
  if (!specialty) return false;
  const s = normalizeSpecialty(specialty);
  return TARGET_SPECIALTY_KEYWORDS.some(k => s.includes(k));
};
const isGeneralNeurology = (specialty?: string) =>
  normalizeSpecialty(specialty).includes('neurolog') && !isTargetSpecialty(specialty);

const getRateClasses = (rate: number | null, goodAt = 95, warningAt = 90) =>
  reportToneClasses(rateTone(rate, goodAt, warningAt));
const getGoalProgressClasses = (actual: number, goal: number | null | undefined) =>
  reportToneClasses(goalTone(actual, goal)).bg;

const normalizeText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const getMissingFields = (patient: Patient) => {
  const missing: string[] = [];
  if (!patient.dpi && !patient.isMinor && !(patient.birthDate && (new Date().getFullYear() - new Date(patient.birthDate).getFullYear()) < 18)) missing.push('DPI');
  if (!patient.billingCode) missing.push('Código Facturación');
  if (!patient.phone) missing.push('Teléfono');
  if (!patient.gender) missing.push('Género');
  if (!patient.referralChannel) missing.push('Canal Referencia');
  if (!patient.age && !patient.birthDate) missing.push('Edad/Fecha Nac.');
  if (!patient.address?.department) missing.push('Dirección');
  return missing;
};

const getAgeFromBirthDate = (birthDate?: string) => {
  if (!birthDate) return undefined;
  const date = new Date(birthDate);
  if (Number.isNaN(date.getTime())) return undefined;
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  const m = today.getMonth() - date.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < date.getDate())) {
    age--;
  }
  return age;
};

const getIsoWeekKey = (date: Date) => {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

const getIsoWeekStart = (date: Date) => {
  const d = new Date(date);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() + 1 - day);
  d.setHours(0, 0, 0, 0);
  return d;
};

const appointmentToDate = (value: any) => {
  if (!value) return undefined;
  if (value.toDate) return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  return new Date(value);
};

const getAppointmentDurationMinutes = (appt: Appointment) => {
  if (appt.duration && Number.isFinite(appt.duration)) return Number(appt.duration);
  const start = appointmentToDate(appt.date);
  const end = appointmentToDate(appt.endDate);
  if (start && end) {
    const diff = (end.getTime() - start.getTime()) / 60000;
    return diff > 0 ? diff : 0;
  }
  return appt.consultationType === 'Nueva' ? 60 : 30;
};

const getRealDurationMinutes = (cons: any, appt?: any): number | null => {
  // Fuente principal: checkedInAt/checkedOutAt (marca recepción)
  if (appt?.checkedInAt && appt?.checkedOutAt) {
    const diff = (appt.checkedOutAt - appt.checkedInAt) / 60000;
    return diff > 0 ? diff : 0;
  }
  // Fallback: Consultation.date → finishedAt
  if (!cons.finishedAt || !cons.date) return null;
  const diff = (cons.finishedAt - cons.date) / 60000;
  return diff > 0 ? diff : 0;
};

// Tiempo NORMAL: dentro de la duración estimada
const getNormalMinutes = (elapsedMin: number, estimatedMin: number): number => {
  return Math.min(elapsedMin, estimatedMin);
};

// Tiempo EXTRA: excedió la duración estimada
const getExtraMinutes = (elapsedMin: number, estimatedMin: number): number => {
  return Math.max(0, elapsedMin - estimatedMin);
};

const getBillableMinutes = (cons: any, appt: Appointment | undefined): number => {
  if (cons.status === 'abandoned') return 0;
  if ((appt as any)?.timeCounted === false) return 0;
  const real = getRealDurationMinutes(cons, appt);
  if (real === null) return 0;
  const estimated = appt ? getAppointmentDurationMinutes(appt) : (cons.consultationType === 'Nueva' ? 60 : 30);
  // El tiempo extra solo suma si el administrador lo incluyó explícitamente.
  if ((appt as any)?.extraTimeCounted === true) return real;
  return Math.min(real, estimated);
};

const downloadWorkbook = async (workbook: any, fileName: string) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.URL.revokeObjectURL(url);
};

const addWorkbookTitle = (sheet: any, title: string, subtitle: string) => {
  sheet.mergeCells('B2:F2');
  const titleCell = sheet.getCell('B2');
  titleCell.value = title;
  titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };

  sheet.mergeCells('B3:F3');
  const subtitleCell = sheet.getCell('B3');
  subtitleCell.value = subtitle;
  subtitleCell.font = { name: 'Arial', size: 11, italic: true, color: { argb: 'FF64748B' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left' };
};

const applyHeaderStyle = (row: any, color: string) => {
  row.height = 28;
  row.eachCell((cell: any) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } } };
  });
};

// =====================================================================
// PHARMACY FILL RATE — la lógica vive en src/utils/pharmacyFillRate.ts
// para que sea testeable de forma aislada.
// =====================================================================


export const ReportsDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ReportTab>('overview');
  const [startDate, setStartDate] = useState(getGuatemalaToday());
  const [endDate, setEndDate] = useState(getGuatemalaToday());
  const [loading, setLoading] = useState(false);
  const [allPatients, setAllPatients] = useState<Patient[]>([]);
  const [allAppointments, setAllAppointments] = useState<Appointment[]>([]);
  const [allConsultations, setAllConsultations] = useState<Consultation[]>([]);
  const [reportDataError, setReportDataError] = useState(false);
  const refreshRequestId = useRef(0);
  const [allExtraPatients, setAllExtraPatients] = useState<Patient[]>([]);
  const [inventoryMeds, setInventoryMeds] = useState<MedicineCatalogItem[]>([]);
  const [externalMeds, setExternalMeds] = useState<MedicineCatalogItem[]>([]);
  const [inventoryWithStock, setInventoryWithStock] = useState<Medicine[]>([]);
  const [inventoryLoadStatus, setInventoryLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [allCatalogMeds, setAllCatalogMeds] = useState<Medicine[]>([]);
  const [moleculeOverlap, setMoleculeOverlap] = useState<MoleculeOverlapReport>({ overlaps: [], totalExternalMedsWithInternalMolecule: 0, uniqueMoleculesCount: 0, totalInternalMeds: 0, totalExternalMeds: 0 });
  const [pathologies, setPathologies] = useState<Pathology[]>([]);
  const [doctorDiagnosisCategories, setDoctorDiagnosisCategories] = useState<Map<string, CategorizationResult>>(new Map());
  const [diagnosisDetailModal, setDiagnosisDetailModal] = useState<{
    open: boolean;
    doctorName: string;
    category: CategorizationResult | null;
  }>({ open: false, doctorName: '', category: null });
  const [doctors, setDoctors] = useState<UserProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [doctorSchedules, setDoctorSchedules] = useState<DoctorDaySchedule[]>([]);

  const [pharmacyReports, setPharmacyReports] = useState<PharmacySalesReportMeta[]>([]);
  const [selectedReportId, setSelectedReportId] = useState('');
  const [pharmacyAllRows, setPharmacyAllRows] = useState<PharmacySaleRow[]>([]);
  const [showMissingMedicines, setShowMissingMedicines] = useState(false);
  const [pharmacyDateStart, setPharmacyDateStart] = useState(getGuatemalaToday());
  const [pharmacyDateEnd, setPharmacyDateEnd] = useState(getGuatemalaToday());
  const [pharmacyConsultations, setPharmacyConsultations] = useState<Consultation[]>([]);
  const [pharmacyGroupFilter, setPharmacyGroupFilter] = useState<'all' | 'target' | 'general'>('all');
  const [pharmacySpecialtyFilter, setPharmacySpecialtyFilter] = useState<string>('all');
  const [showPharmacyMissingMedicines, setShowPharmacyMissingMedicines] = useState(false);
  // Filtro de especialidad para el tablero de calidad (G: especialidades objetivo + neurología general)
  const [qualitySpecialtyFilter, setQualitySpecialtyFilter] = useState<string>('all');
  const [reportOriginFilter, setReportOriginFilter] = useState<string>('all');
  const [appointmentCreatorFilter, setAppointmentCreatorFilter] = useState<string>('all');
  const [appointmentConfirmedFilter, setAppointmentConfirmedFilter] = useState<string>('all');
  const [appointmentPaidFilter, setAppointmentPaidFilter] = useState<string>('all');
  const [appointmentCheckedInFilter, setAppointmentCheckedInFilter] = useState<string>('all');
  const [appointmentDoctorFilter, setAppointmentDoctorFilter] = useState<string>('all');
  const [appointmentStatusFilter, setAppointmentStatusFilter] = useState<string>('all');
  const [appointmentDetailPage, setAppointmentDetailPage] = useState(1);

  const patientOriginById = useMemo(() => new Map(
    [...allPatients, ...allExtraPatients].map(patient => [
      patient.id,
      String(patient.origin || '').trim() || 'Sin dato',
    ])
  ), [allPatients, allExtraPatients]);

  const originOptions = useMemo(() => {
    const counts = new Map<string, number>();
    [...allPatients, ...allExtraPatients].forEach(patient => {
      const origin = String(patient.origin || '').trim() || 'Sin dato';
      counts.set(origin, (counts.get(origin) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value, 'es'));
  }, [allPatients, allExtraPatients]);

  const originFilteredPatientIds = useMemo(() => {
    if (reportOriginFilter === 'all') return null;
    return new Set(
      [...allPatients, ...allExtraPatients]
        .filter(patient => (String(patient.origin || '').trim() || 'Sin dato') === reportOriginFilter)
        .map(patient => patient.id)
    );
  }, [allPatients, allExtraPatients, reportOriginFilter]);

  useEffect(() => {
    if (reportOriginFilter !== 'all' && !originOptions.some(option => option.value === reportOriginFilter)) {
      setReportOriginFilter('all');
    }
  }, [originOptions, reportOriginFilter]);

  const patients = useMemo(
    () => originFilteredPatientIds ? allPatients.filter(patient => originFilteredPatientIds.has(patient.id)) : allPatients,
    [allPatients, originFilteredPatientIds]
  );
  const extraPatients = useMemo(
    () => originFilteredPatientIds ? allExtraPatients.filter(patient => originFilteredPatientIds.has(patient.id)) : allExtraPatients,
    [allExtraPatients, originFilteredPatientIds]
  );
  const consultations = useMemo(
    () => originFilteredPatientIds ? allConsultations.filter(c => originFilteredPatientIds.has(c.patientId)) : allConsultations,
    [allConsultations, originFilteredPatientIds]
  );
  const appointments = useMemo(
    () => originFilteredPatientIds ? allAppointments.filter(a => originFilteredPatientIds.has(a.patientId)) : allAppointments,
    [allAppointments, originFilteredPatientIds]
  );

  const userNameById = useMemo(() => new Map(
    allUsers.map(user => [user.uid, user.name || user.email || user.uid])
  ), [allUsers]);

  const appointmentAuditSummary = useMemo(() => {
    const rows = new Map<string, {
      uid: string;
      name: string;
      created: number;
      confirmed: number;
      paid: number;
      checkedIn: number;
      cancelled: number;
      noShow: number;
    }>();
    const ensure = (uid?: string) => {
      if (!uid) return null;
      const existing = rows.get(uid);
      if (existing) return existing;
      const next = {
        uid,
        name: userNameById.get(uid) || uid,
        created: 0,
        confirmed: 0,
        paid: 0,
        checkedIn: 0,
        cancelled: 0,
        noShow: 0,
      };
      rows.set(uid, next);
      return next;
    };
    appointments.forEach(appointment => {
      const created = ensure(appointment.createdBy);
      if (created) {
        created.created += 1;
        if (appointment.status === 'cancelled') created.cancelled += 1;
        if (appointment.status === 'no_show') created.noShow += 1;
      }
      const confirmed = ensure(appointment.confirmedBy);
      if (confirmed) confirmed.confirmed += 1;
      const paid = ensure(appointment.paidBy);
      if (paid) paid.paid += 1;
      const checkedIn = ensure(appointment.checkedInBy);
      if (checkedIn) checkedIn.checkedIn += 1;
    });
    return Array.from(rows.values()).sort((a, b) => b.created - a.created || a.name.localeCompare(b.name, 'es'));
  }, [appointments, userNameById]);

  const appointmentUserOptions = useMemo(() => {
    const map = new Map<string, string>();
    appointments.forEach(appointment => {
      [appointment.createdBy, appointment.confirmedBy, appointment.paidBy, appointment.checkedInBy]
        .filter((uid): uid is string => !!uid)
        .forEach(uid => {
          if (!map.has(uid)) map.set(uid, userNameById.get(uid) || uid);
        });
    });
    return Array.from(map, ([uid, name]) => ({ uid, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [appointments, userNameById]);

  const appointmentDoctorOptions = useMemo(
    () => Array.from(new Set(appointments.map(appointment => appointment.doctorName).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'es')),
    [appointments]
  );

  const appointmentStatusOptions = useMemo(
    () => Array.from(new Set(appointments.map(appointment => appointment.status).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'es')),
    [appointments]
  );

  const filteredAppointmentsForAudit = useMemo(() => {
    const matchesUser = (uid: string | undefined, filter: string) => filter === 'all' || uid === filter;
    return appointments.filter(appointment => {
      if (!matchesUser(appointment.createdBy, appointmentCreatorFilter)) return false;
      if (!matchesUser(appointment.confirmedBy, appointmentConfirmedFilter)) return false;
      if (!matchesUser(appointment.paidBy, appointmentPaidFilter)) return false;
      if (!matchesUser(appointment.checkedInBy, appointmentCheckedInFilter)) return false;
      if (appointmentDoctorFilter !== 'all' && appointment.doctorName !== appointmentDoctorFilter) return false;
      if (appointmentStatusFilter !== 'all' && appointment.status !== appointmentStatusFilter) return false;
      return true;
    });
  }, [
    appointments,
    appointmentCreatorFilter,
    appointmentConfirmedFilter,
    appointmentPaidFilter,
    appointmentCheckedInFilter,
    appointmentDoctorFilter,
    appointmentStatusFilter,
  ]);

  const appointmentDetailTotalPages = Math.max(
    1,
    Math.ceil(filteredAppointmentsForAudit.length / APPOINTMENT_AUDIT_PAGE_SIZE)
  );
  const appointmentDetailCurrentPage = Math.min(appointmentDetailPage, appointmentDetailTotalPages);
  const pagedAppointmentsForAudit = useMemo(() => {
    const start = (appointmentDetailCurrentPage - 1) * APPOINTMENT_AUDIT_PAGE_SIZE;
    return filteredAppointmentsForAudit.slice(start, start + APPOINTMENT_AUDIT_PAGE_SIZE);
  }, [filteredAppointmentsForAudit, appointmentDetailCurrentPage]);
  const appointmentDetailPageNumbers = useMemo(() => {
    const total = appointmentDetailTotalPages;
    const current = appointmentDetailCurrentPage;
    const windowSize = 5;
    const start = Math.max(1, Math.min(current - Math.floor(windowSize / 2), total - windowSize + 1));
    const end = Math.min(total, start + windowSize - 1);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [appointmentDetailTotalPages, appointmentDetailCurrentPage]);

  useEffect(() => {
    setAppointmentDetailPage(1);
  }, [filteredAppointmentsForAudit]);

  const clearAppointmentFilters = () => {
    setAppointmentCreatorFilter('all');
    setAppointmentConfirmedFilter('all');
    setAppointmentPaidFilter('all');
    setAppointmentCheckedInFilter('all');
    setAppointmentDoctorFilter('all');
    setAppointmentStatusFilter('all');
  };
  const [overviewSpecialtyView, setOverviewSpecialtyView] = useState<'target' | 'general'>('target');
  const [consultationGoals, setConsultationGoals] = useState<AnnualConsultationGoals | null>(null);
  // Selector de vista para el gráfico Semana ISO (J2)
  const [isoChartView, setIsoChartView] = useState<string>('all');
  const [uploadingPharmacy, setUploadingPharmacy] = useState(false);
  const [showPharmacyUploadModal, setShowPharmacyUploadModal] = useState(false);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [uploadDateStart, setUploadDateStart] = useState(getGuatemalaToday());
  const [uploadDateEnd, setUploadDateEnd] = useState(getGuatemalaToday());
  const [selectedMedicationForModal, setSelectedMedicationForModal] = useState<{name: string, isExternal: boolean} | null>(null);
  const [selectedMoleculeForModal, setSelectedMoleculeForModal] = useState<string | null>(null);
  const [moleculeModalTab, setMoleculeModalTab] = useState<'internal' | 'external' | 'doctors'>('internal');

  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedMedicineName, setSelectedMedicineName] = useState('');
  const [selectedMatrixWeek, setSelectedMatrixWeek] = useState<string | null>(null);
  const [selectedDoctorWeek, setSelectedDoctorWeek] = useState<string | null>(null);

  // Quality filters
  const [qualitySeverityFilter, setQualitySeverityFilter] = useState<'all' | 'critical' | 'alert' | 'ok'>('all');
  const [qualityOperatorFilter, setQualityOperatorFilter] = useState('');

  // Medicine filters
  const [medFilterDoctor, setMedFilterDoctor] = useState('');
  const [medFilterSpecialty, setMedFilterSpecialty] = useState('');
  const [medFilterMolecule, setMedFilterMolecule] = useState('');

  // Capacity expansion
  const [expandedCapacityCategory, setExpandedCapacityCategory] = useState<string | null>(null);

  // Diagnosis grouping filter
  const [diagnosisGroupBy, setDiagnosisGroupBy] = useState<'specialty' | 'doctor'>('specialty');

  // Normalization
  const [normRules, setNormRules] = useState<MedNormalizationRule[]>([]);
  const [normSubView, setNormSubView] = useState<'detect' | 'rules'>('detect');
  const [normManualDirty, setNormManualDirty] = useState('');
  const [normManualCanonicalText, setNormManualCanonicalText] = useState('');
  const [normSaving, setNormSaving] = useState(false);
  const [normManualCanonicalMap, setNormManualCanonicalMap] = useState<Record<string, string>>({});
  const [normIgnoredClusters, setNormIgnoredClusters] = useState<string[]>([]);

  const [showMissingModal, setShowMissingModal] = useState(false);
  const [showSpecialtyModal, setShowSpecialtyModal] = useState<'total' | 'new' | 're' | null>(null);
  const [showTargetSpecialtiesModal, setShowTargetSpecialtiesModal] = useState(false);
  const [showTargetFillRateModal, setShowTargetFillRateModal] = useState(false);
  const [showUnfinishedConsultationsModal, setShowUnfinishedConsultationsModal] = useState(false);
  const [showDoctorsNotPrescribingModal, setShowDoctorsNotPrescribingModal] = useState(false);
  const [showTargetReferralsModal, setShowTargetReferralsModal] = useState(false);
  const [showMegaExportModal, setShowMegaExportModal] = useState(false);
  const [megaExporting, setMegaExporting] = useState(false);

  useEffect(() => {
    if (!selectedMoleculeForModal && !selectedMedicationForModal) return;
    setMoleculeModalTab('internal');
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMoleculeForModal(null);
        setSelectedMedicationForModal(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [selectedMoleculeForModal, selectedMedicationForModal]);

    // Load pathologies catalog and hydrate diagnosis category cache on mount
    useEffect(() => {
      const loadPathologiesAndCache = async () => {
        try {
          const [paths] = await Promise.all([getPathologies(), loadAllCache()]);
          setPathologies(paths);
        } catch (e) {
          console.error('Error loading pathologies or diagnosis cache:', e);
        }
      };
      loadPathologiesAndCache();
    }, []);

  const range = useMemo(() => getDateRange(startDate, endDate), [startDate, endDate]);
  const reportYear = useMemo(() => Number(startDate.slice(0, 4)), [startDate]);

  const sumGoalsInRange = useCallback((totals: number[]) => {
    const [startY, startM, startD] = startDate.split('-').map(Number);
    const [endY, endM, endD] = endDate.split('-').map(Number);
    const isSameYear = startY === endY && startY === reportYear;
    const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();
    if (!isSameYear) return totals.reduce((a, b) => a + b, 0);
    let sum = 0;
    const sM = (startM || 1) - 1;
    const eM = (endM || 1) - 1;
    for (let i = sM; i <= eM; i++) {
      const monthGoal = totals[i] || 0;
      const totalDays = daysInMonth(reportYear, i + 1);
      if (sM === eM) {
        const daysSelected = (endD || 1) - (startD || 1) + 1;
        sum += monthGoal * (daysSelected / totalDays);
      } else if (i === sM) {
        const daysSelected = totalDays - (startD || 1) + 1;
        sum += monthGoal * (daysSelected / totalDays);
      } else if (i === eM) {
        const daysSelected = endD || 1;
        sum += monthGoal * (daysSelected / totalDays);
      } else {
        sum += monthGoal;
      }
    }
    return Math.round(sum);
  }, [startDate, endDate, reportYear]);

  const primeraGoalPeriod = useMemo(
    () => consultationGoals ? sumGoalsInRange(consultationGoals.primeraConsulta.total) : null,
    [consultationGoals, sumGoalsInRange]
  );
  const reconsultaGoalPeriod = useMemo(
    () => consultationGoals ? sumGoalsInRange(consultationGoals.reconsulta.total) : null,
    [consultationGoals, sumGoalsInRange]
  );

  useEffect(() => {
    let cancelled = false;
    // Cargar metas de consulta por especialidad
    consultationGoalsService.get(reportYear).then(cGoals => {
      if (!cancelled) setConsultationGoals(cGoals);
    }).catch(() => {
      console.error('No se pudieron cargar las metas de consulta');
    });

    return () => { cancelled = true; };
  }, [reportYear]);

  const periodLabel = useMemo(() => {
    const fmt = (d: string) => {
      const date = new Date(d + 'T12:00:00');
      return date.toLocaleDateString('es-GT', { day: 'numeric', month: 'short', year: 'numeric' });
    };
    if (startDate === endDate) return fmt(startDate);
    return `${fmt(startDate)} — ${fmt(endDate)}`;
  }, [startDate, endDate]);

  const refreshData = async () => {
    const requestId = ++refreshRequestId.current;
    setLoading(true);
    setReportDataError(false);
    try {
      const [patientsRange, consultationsRange, appointmentsRange, doctorList, userList, inventoryList, externalList, scheduleList, catalogMeds] = await Promise.all([
        reportsService.getPatientsByRange(range.start, range.end),
        reportsService.getConsultationsByRange(range.start, range.end),
        reportsService.getAppointmentsByRange(range.start, range.end),
        reportsService.getDoctors(),
        getAllUsers().catch(() => [] as UserProfile[]),
        reportsService.getInventoryMedicines(),
        reportsService.getExternalMedicines(),
        reportsService.getDoctorSchedulesByRange(startDate, endDate).catch(() => [] as DoctorDaySchedule[]),
        getAllMedicines()
      ]);

      const appointmentPatientIds = Array.from(new Set(appointmentsRange.map(a => a.patientId).filter(Boolean)));
      const knownIds = new Set(patientsRange.map(p => p.id));
      const relatedPatientIds = new Set([...appointmentPatientIds, ...consultationsRange.map(c => c.patientId).filter(Boolean)]);
      const missingIds = Array.from(relatedPatientIds).filter(id => !knownIds.has(id));
      const extra = await reportsService.getPatientsByIds(missingIds);
      if (requestId !== refreshRequestId.current) return;

      setAllPatients(patientsRange);
      setAllConsultations(consultationsRange);
      setAllAppointments(appointmentsRange);
      setAllExtraPatients(extra);
      setDoctors(doctorList);
      setAllUsers(userList);
      setInventoryMeds(inventoryList);
      setDoctorSchedules(scheduleList);
      setExternalMeds(externalList);
      setAllCatalogMeds(catalogMeds);
      setInventoryWithStock(catalogMeds.filter(m => !m.isExternal));
      setInventoryLoadStatus('loaded');

      if (!selectedDoctorId && doctorList.length > 0) {
        setSelectedDoctorId(doctorList[0].uid);
      }

      const topMeds = Array.from(new Set(consultationsRange.flatMap(c => (c.prescription || []).map(p => p.name)))).filter(Boolean);
      if (!selectedMedicineName && topMeds.length > 0) {
        setSelectedMedicineName(topMeds[0]);
      }
    } catch (error) {
      if (requestId !== refreshRequestId.current) return;
      console.error('Error loading reports data', error);
      setReportDataError(true);
      setInventoryLoadStatus('error');
      toast.error('No se pudo cargar la data de reportes');
    } finally {
      if (requestId === refreshRequestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    setPharmacyGroupFilter('all');
    setPharmacySpecialtyFilter('all');
    refreshData();
  }, [startDate, endDate]);

  // Load normalization rules
  const refreshNormRules = async () => {
    try {
      const rules = await medicineNormalizationService.getRules();
      setNormRules(rules);
    } catch (e) {
      console.warn('Could not load normalization rules', e);
    }
  };
  useEffect(() => { refreshNormRules(); }, []);

  useEffect(() => {
    pharmacySalesService.listReports()
      .then(reports => {
        setPharmacyReports(reports);
        if (reports.length > 0) setSelectedReportId(current => current || reports[0].id);
      })
      .catch(() => setPharmacyReports([]));
  }, []);

  useEffect(() => {
    if (!selectedReportId) {
      setPharmacyAllRows([]);
      return;
    }
    pharmacySalesService.getReportRowsByRange(selectedReportId)
      .then(setPharmacyAllRows)
      .catch(() => setPharmacyAllRows([]));
  }, [selectedReportId]);

  const parseDateFromFileName = (fileName: string): { start: string; end: string } | null => {
    const lower = fileName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const months: Record<string, number> = {
      enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
      julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11
    };
    // Pattern: "13 abril 2025" or "13 de abril 2025"
    const longMatch = lower.match(/(\d{1,2})\s*(?:de\s+)?(\w+)\s*(?:de\s+)?(\d{4})/);
    if (longMatch) {
      const day = parseInt(longMatch[1]);
      const month = months[longMatch[2]];
      const year = parseInt(longMatch[3]);
      if (month !== undefined && !isNaN(day) && !isNaN(year)) {
        const d = new Date(year, month, day);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return { start: `${y}-${m}-${dd}`, end: `${y}-${m}-${dd}` };
      }
    }
    // Pattern: "2025-04-13" or "13-04-2025" or "13/04/2025"
    const isoMatch = lower.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
      const y = parseInt(isoMatch[1]);
      const m = parseInt(isoMatch[2]);
      const d = parseInt(isoMatch[3]);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        return { start: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, end: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
      }
    }
    const dmyMatch = lower.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmyMatch) {
      const d = parseInt(dmyMatch[1]);
      const m = parseInt(dmyMatch[2]);
      const y = parseInt(dmyMatch[3]);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        return { start: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, end: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
      }
    }
    return null;
  };

  useEffect(() => {
    const report = pharmacyReports.find(r => r.id === selectedReportId);
    if (!report) return;

    // 1. Try stored metadata dates
    const toMs = (v: any): number => {
      if (typeof v === 'number') return v;
      if (v?.toDate) return v.toDate().getTime();
      if (v?.seconds) return v.seconds * 1000;
      const parsed = new Date(v).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };
    const ds = toMs(report.dateStart);
    const de = toMs(report.dateEnd);
    if (ds > 0 && de > 0) {
      setPharmacyDateStart(msToGtDateStr(ds));
      setPharmacyDateEnd(msToGtDateStr(de));
      return;
    }

    // 2. Fallback: parse from filename
    if (report.fileName) {
      const parsed = parseDateFromFileName(report.fileName);
      if (parsed) {
        setPharmacyDateStart(parsed.start);
        setPharmacyDateEnd(parsed.end);
      }
    }
  }, [selectedReportId, pharmacyReports]);

  useEffect(() => {
    if (!pharmacyDateStart || !pharmacyDateEnd) return;
    const pStart = new Date(gtDateToMs(pharmacyDateStart));
    const pEnd = new Date(gtDateToMs(pharmacyDateEnd, true));
    reportsService.getConsultationsByRange(pStart, pEnd)
      .then(setPharmacyConsultations)
      .catch(() => setPharmacyConsultations([]));
  }, [pharmacyDateStart, pharmacyDateEnd]);

  const pharmacyRows = useMemo(() => {
    if (!pharmacyAllRows.length) return [];
    const startMs = gtDateToMs(pharmacyDateStart);
    const endMs = gtDateToMs(pharmacyDateEnd, true);
    return pharmacyAllRows.filter(row => {
      if (!row.dateMs) return true;
      return row.dateMs >= startMs && row.dateMs <= endMs;
    });
  }, [pharmacyAllRows, pharmacyDateStart, pharmacyDateEnd]);

  const pharmacySalesSummary = useMemo(() => {
    return calculatePharmacySalesSummary(pharmacyRows, allCatalogMeds);
  }, [pharmacyRows, allCatalogMeds]);

  const handleUploadPharmacyReport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    setPendingUploadFile(file);
    const today = getGuatemalaToday();
    setUploadDateStart(today);
    setUploadDateEnd(today);
    setShowPharmacyUploadModal(true);
  };

  const confirmPharmacyUpload = async () => {
    if (!pendingUploadFile) return;
    setUploadingPharmacy(true);
    setShowPharmacyUploadModal(false);
    try {
      const pStartMs = gtDateToMs(uploadDateStart);
      const pEndMs = gtDateToMs(uploadDateEnd, true);
      const result = await pharmacySalesService.uploadReport(pendingUploadFile, 'admin', pStartMs, pEndMs);
      toast.success(`Reporte cargado (${result.rowCount} filas)`);
      const reports = await pharmacySalesService.listReports();
      setPharmacyReports(reports);
      if (reports.length > 0) setSelectedReportId(reports[0].id);
    } catch (error) {
      console.error('Error uploading pharmacy report', error);
      toast.error('No se pudo cargar el reporte de farmacia');
    } finally {
      setUploadingPharmacy(false);
      setPendingUploadFile(null);
    }
  };

  const patientDirectory = useMemo(() => {
    const map = new Map<string, Patient>();
    [...patients, ...extraPatients].forEach(p => map.set(p.id, p));
    return map;
  }, [patients, extraPatients]);

  const arrivedAppointments = useMemo(() => {
    const arrivedStatuses = new Set(['paid_checked_in', 'resident_intake', 'in_progress', 'completed']);
    return appointments.filter(a => arrivedStatuses.has(a.status));
  }, [appointments]);

  const arrivedPatients = useMemo(() => {
    return arrivedAppointments.map(appt => {
      const patient = patientDirectory.get(appt.patientId);
      return {
        appointment: appt,
        patient
      };
    });
  }, [arrivedAppointments, patientDirectory]);

  const medicineIndex = useMemo(() => {
    const map = new Map<string, MedicineCatalogItem>();
    [...inventoryMeds, ...externalMeds].forEach(med => {
      const key = normalizeText(med.name);
      if (key) map.set(key, med);
    });
    return map;
  }, [inventoryMeds, externalMeds]);

  const prescriptionItems = useMemo(() => {
    const items: Array<PrescriptionItem & { doctorId?: string; doctorName?: string; patientName?: string; activeIngredient?: string; provider?: string; consultationDate?: number }> = [];
    consultations.forEach(c => {
      (c.prescription || []).forEach(item => {
        const key = normalizeText(item.name || '');
        const medInfo = medicineIndex.get(key);
        items.push({
          ...item,
          doctorId: c.doctorId,
          doctorName: c.doctorName,
          patientName: c.patientName,
          activeIngredient: medInfo?.activeIngredient,
          provider: medInfo?.provider,
          consultationDate: c.date
        });
      });
    });
    return items;
  }, [consultations, medicineIndex]);

  const missingAppointments = useMemo(() => {
    return arrivedAppointments.filter(appt => {
      const apptDate = appointmentToDate(appt.date);
      if (!apptDate) return false;
      const apptDateStr = apptDate.toDateString();
      const hasConsultation = consultations.some(c =>
        c.patientId === appt.patientId &&
        new Date(c.date).toDateString() === apptDateStr
      );
      return !hasConsultation;
    });
  }, [arrivedAppointments, consultations]);

  const closedPharmacyConsultations = useMemo(
    () => getClosedConsultations(consultations),
    [consultations]
  );

  const availablePharmacySpecialties = useMemo(() => {
    const counts = new Map<string, number>();
    closedPharmacyConsultations
      .filter(c => {
        if (pharmacyGroupFilter === 'all') return true;
        const isTarget = isTargetSpecialty(c.doctorSpecialty);
        return pharmacyGroupFilter === 'target' ? isTarget : !isTarget;
      })
      .forEach(c => {
        const specialty = (c.doctorSpecialty || 'Sin especialidad').trim();
        counts.set(specialty, (counts.get(specialty) || 0) + 1);
      });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
  }, [closedPharmacyConsultations, pharmacyGroupFilter]);

  useEffect(() => {
    if (pharmacySpecialtyFilter === 'all') return;
    if (!availablePharmacySpecialties.some(item => item.name === pharmacySpecialtyFilter)) {
      setPharmacySpecialtyFilter('all');
    }
  }, [availablePharmacySpecialties, pharmacySpecialtyFilter]);

  const filteredPharmacyConsultations = useMemo(() => {
    return closedPharmacyConsultations.filter(c => {
      if (pharmacyGroupFilter !== 'all') {
        const isTarget = isTargetSpecialty(c.doctorSpecialty);
        if (pharmacyGroupFilter === 'target' ? !isTarget : isTarget) return false;
      }
      if (pharmacySpecialtyFilter !== 'all') {
        const specialty = (c.doctorSpecialty || 'Sin especialidad').trim();
        if (specialty !== pharmacySpecialtyFilter) return false;
      }
      return true;
    });
  }, [closedPharmacyConsultations, pharmacyGroupFilter, pharmacySpecialtyFilter]);

  const pharmacyFillRate = useMemo(() => {
    return calculatePharmacyFillRate(filteredPharmacyConsultations, inventoryWithStock);
  }, [filteredPharmacyConsultations, inventoryWithStock]);

  const showPharmacyMissingStockColumn = useMemo(
    () => pharmacyFillRate.missingMedicines.some(med => !med.isExternal),
    [pharmacyFillRate.missingMedicines]
  );

  const prescriptionCoverageByType = useMemo(() => {
    const completed = filteredPharmacyConsultations;
    const summarize = (type: 'Nueva' | 'Reconsulta') => {
      const group = completed.filter(c => c.consultationType === type);
      const withPrescription = group.filter(c => !!c.prescription?.length).length;
      return { total: group.length, withPrescription, rate: group.length ? withPrescription / group.length * 100 : 0 };
    };
    return { new: summarize('Nueva'), revisit: summarize('Reconsulta') };
  }, [filteredPharmacyConsultations]);

  const weeklyFillRate = useMemo(() => {
    const range = getDateRange(startDate, endDate);
    return calculateWeeklyFillRate(filteredPharmacyConsultations, inventoryWithStock, range.start, range.end);
  }, [filteredPharmacyConsultations, inventoryWithStock, startDate, endDate]);

  const kpis = useMemo(() => {
    const closedConsultationSummary = summarizeClosedConsultations(consultations);
    const totalAppointments = appointments.length;
    const totalArrived = arrivedAppointments.length;
    const noShows = appointments.filter(a => a.status === 'no_show').length;
    const totalPrescriptionItems = prescriptionItems.reduce((acc, item) => acc + (item.quantity || 1), 0);
    return {
      totalConsultations: closedConsultationSummary.total,
      totalAppointments,
      totalArrived,
      noShows,
      totalPrescriptionItems,
      newConsultations: closedConsultationSummary.newConsultations,
      reConsultations: closedConsultationSummary.reConsultations,
      missingAppointments
    };
  }, [consultations, appointments, arrivedAppointments, prescriptionItems, missingAppointments]);

  const unfinishedConsultationsList = useMemo(() => {
    return consultations.filter(c => c.status !== 'finished' && c.status !== 'delivered');
  }, [consultations]);

  const doctorsNotPrescribingList = useMemo(() => {
    return consultations.filter(c => 
      (c.status === 'finished' || c.status === 'delivered') && 
      (!c.prescription || c.prescription.length === 0)
    );
  }, [consultations]);

  const unfinishedByDoctor = useMemo(() => {
    const byDoctor = new Map<string, { doctorName: string; count: number }>();
    unfinishedConsultationsList.forEach(consultation => {
      const doctorName = consultation.doctorName || 'Médico sin asignar';
      const item = byDoctor.get(doctorName) || { doctorName, count: 0 };
      item.count += 1;
      byDoctor.set(doctorName, item);
    });
    return Array.from(byDoctor.values()).sort((a, b) => b.count - a.count || a.doctorName.localeCompare(b.doctorName, 'es'));
  }, [unfinishedConsultationsList]);

  const noPrescriptionByDoctor = useMemo(() => {
    const byDoctor = new Map<string, { doctorName: string; count: number }>();
    doctorsNotPrescribingList.forEach(consultation => {
      const doctorName = consultation.doctorName || 'Médico sin asignar';
      const item = byDoctor.get(doctorName) || { doctorName, count: 0 };
      item.count += 1;
      byDoctor.set(doctorName, item);
    });
    return Array.from(byDoctor.values()).sort((a, b) => b.count - a.count || a.doctorName.localeCompare(b.doctorName, 'es'));
  }, [doctorsNotPrescribingList]);

  const specialtyReports = useMemo(() =>
    summarizeSpecialtyReports(consultations, inventoryWithStock, isTargetSpecialty),
    [consultations, inventoryWithStock]);
  const selectedSpecialtySummary = specialtyReports[overviewSpecialtyView];
  const overviewFillRate = useMemo(() => {
    const closed = getClosedConsultations(consultations);
    const group = closed.filter(c => overviewSpecialtyView === 'target'
      ? isTargetSpecialty(c.doctorSpecialty)
      : !isTargetSpecialty(c.doctorSpecialty));
    return calculatePharmacyFillRate(group, inventoryWithStock);
  }, [consultations, inventoryWithStock, overviewSpecialtyView]);
  const showOverviewMissingStockColumn = useMemo(
    () => overviewFillRate.missingMedicines.some(med => !med.isExternal),
    [overviewFillRate.missingMedicines]
  );
  const targetSpecialtyBreakdown = useMemo(() => {
    const grouped = new Map<string, { total: number; newCount: number; revisitCount: number; withPrescription: number }>();
    getClosedConsultations(consultations).filter(item => isTargetSpecialty(item.doctorSpecialty)).forEach(item => {
      const specialty = (item.doctorSpecialty || 'Sin especialidad').trim();
      const metrics = grouped.get(specialty) || { total: 0, newCount: 0, revisitCount: 0, withPrescription: 0 };
      metrics.total += 1;
      if (item.consultationType === 'Nueva') metrics.newCount += 1;
      if (item.consultationType === 'Reconsulta') metrics.revisitCount += 1;
      if (item.prescription?.length) metrics.withPrescription += 1;
      grouped.set(specialty, metrics);
    });
    return Array.from(grouped, ([specialty, metrics]) => ({ specialty, ...metrics }))
      .sort((a, b) => b.total - a.total || a.specialty.localeCompare(b.specialty, 'es'));
  }, [consultations]);

  const targetGoalRows = useMemo(() => {
    if (!consultationGoals) {
      return targetSpecialtyBreakdown.map(item => ({ ...item, goalFirst: 0, goalRevisit: 0 }))
        .sort((a, b) => b.total - a.total || a.specialty.localeCompare(b.specialty, 'es'));
    }
    const firstGoals = consultationGoals.primeraConsulta.specialties.filter(item => item.category === 'objetivo');
    const reGoals = consultationGoals.reconsulta.specialties.filter(item => item.category === 'objetivo');
    const specialtyNames = Array.from(new Set([
      ...firstGoals.map(item => item.specialty),
      ...reGoals.map(item => item.specialty),
    ]));
    const matchesGoal = (actual: string, goal: string) => {
      const a = normalizeSpecialty(actual);
      const g = normalizeSpecialty(goal);
      return !!a && !!g && (a.includes(g) || g.includes(a));
    };
    const matchedActualIndexes = new Set<number>();
    const rows = specialtyNames.map(specialty => {
      const firstGoal = firstGoals.find(item => item.specialty === specialty);
      const reGoal = reGoals.find(item => item.specialty === specialty);
      const actualRows = targetSpecialtyBreakdown.filter((item, index) => {
        if (matchedActualIndexes.has(index)) return false;
        const match = matchesGoal(item.specialty, specialty);
        if (match) matchedActualIndexes.add(index);
        return match;
      });
      return {
        specialty,
        goalFirst: firstGoal ? sumGoalsInRange(firstGoal.values) : 0,
        goalRevisit: reGoal ? sumGoalsInRange(reGoal.values) : 0,
        newCount: actualRows.reduce((sum, item) => sum + item.newCount, 0),
        revisitCount: actualRows.reduce((sum, item) => sum + item.revisitCount, 0),
        total: actualRows.reduce((sum, item) => sum + item.total, 0),
        withPrescription: actualRows.reduce((sum, item) => sum + item.withPrescription, 0),
      };
    });
    targetSpecialtyBreakdown.forEach((item, index) => {
      if (matchedActualIndexes.has(index)) return;
      rows.push({
        specialty: item.specialty,
        goalFirst: 0,
        goalRevisit: 0,
        newCount: item.newCount,
        revisitCount: item.revisitCount,
        total: item.total,
        withPrescription: item.withPrescription,
      });
    });
    return rows.sort((a, b) => b.total - a.total || a.specialty.localeCompare(b.specialty, 'es'));
  }, [consultationGoals, targetSpecialtyBreakdown, sumGoalsInRange]);

  const targetGoalTotals = useMemo(() => {
    const goalFirst = targetGoalRows.reduce((sum, item) => sum + item.goalFirst, 0);
    const goalRevisit = targetGoalRows.reduce((sum, item) => sum + item.goalRevisit, 0);
    return { goalFirst, goalRevisit, total: goalFirst + goalRevisit };
  }, [targetGoalRows]);

  const targetFillRateRows = useMemo(() => {
    const grouped = new Map<string, Consultation[]>();
    getClosedConsultations(consultations)
      .filter(item => isTargetSpecialty(item.doctorSpecialty))
      .forEach(item => {
        const specialty = (item.doctorSpecialty || 'Sin especialidad').trim();
        const list = grouped.get(specialty) || [];
        list.push(item);
        grouped.set(specialty, list);
      });
    return Array.from(grouped.entries())
      .map(([specialty, list]) => {
        const fillRate = calculatePharmacyFillRate(list, inventoryWithStock);
        const complete = fillRate.buckets['100%'];
        return {
          specialty,
          totalRecipes: fillRate.totalRecipes,
          complete,
          completeRate: fillRate.totalRecipes > 0 ? (complete / fillRate.totalRecipes) * 100 : 0,
          missing: fillRate.missingMedicines.length,
          incomplete: fillRate.totalRecipes - complete,
        };
      })
      .sort((a, b) => b.totalRecipes - a.totalRecipes || a.specialty.localeCompare(b.specialty, 'es'));
  }, [consultations, inventoryWithStock]);

  const specialExamOrderRows = useMemo(() => getSpecialExamOrderRows(consultations), [consultations]);
  const selectedSpecialtyLabel = overviewSpecialtyView === 'target' ? 'Especialidades objetivo' : 'Neurología general';
  const selectedPrescriptionClasses = reportToneClasses(selectedSpecialtySummary.total > 0
    ? rateTone(selectedSpecialtySummary.prescriptionRate, 80, 50) : 'neutral');
  const selectedFillClasses = reportToneClasses(selectedSpecialtySummary.withPrescription > 0
    ? rateTone(selectedSpecialtySummary.fillableRate, 80, 50) : 'neutral');
  const allPrescriptionClasses = reportToneClasses(specialtyReports.all.total > 0
    ? rateTone(specialtyReports.all.prescriptionRate, 80, 50) : 'neutral');
  const allFillClasses = reportToneClasses(specialtyReports.all.withPrescription > 0
    ? rateTone(specialtyReports.all.fillableRate, 80, 50) : 'neutral');

  const noPrescriptionReasonsSummary = useMemo(() => {
    const map = new Map<string, number>();
    doctorsNotPrescribingList.forEach(c => {
      const reason = c.noPrescriptionReasonCategory || 'Sin clasificar';
      map.set(reason, (map.get(reason) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [doctorsNotPrescribingList]);

  const matrixByWeek = useMemo(() => {
    const map = new Map<string, {
      week: string;
      total: number;
      critical: number;
      alert: number;
      patients: Patient[];
      consultations: Consultation[];
      appointments: Appointment[];
    }>();

    // Group Patients
    patients.forEach(p => {
      const createdAt = p.createdAt?.toDate ? p.createdAt.toDate() : p.createdAt ? new Date(p.createdAt) : null;
      if (!createdAt) return;
      const key = getIsoWeekKey(createdAt);
      const missing = getMissingFields(p);
      const critical = missing.length >= 5;
      const alert = missing.length >= 3 && missing.length < 5;

      const current = map.get(key) || {
        week: key, total: 0, critical: 0, alert: 0,
        patients: [], consultations: [], appointments: []
      };
      current.total += 1;
      if (critical) current.critical += 1;
      if (alert) current.alert += 1;
      current.patients.push(p);
      map.set(key, current);
    });

    // Group Consultations
    consultations.forEach(c => {
      const date = new Date(c.date);
      const key = getIsoWeekKey(date);
      const current = map.get(key) || {
        week: key, total: 0, critical: 0, alert: 0,
        patients: [], consultations: [], appointments: []
      };
      current.consultations.push(c);
      map.set(key, current);
    });

    // Group Appointments
    appointments.forEach(a => {
      const date = appointmentToDate(a.date);
      if (!date) return;
      const key = getIsoWeekKey(date);
      const current = map.get(key) || {
        week: key, total: 0, critical: 0, alert: 0,
        patients: [], consultations: [], appointments: []
      };
      current.appointments.push(a);
      map.set(key, current);
    });

    return Array.from(map.values()).sort((a, b) => b.week.localeCompare(a.week));
  }, [patients, consultations, appointments]);

  const selectedMatrixWeekData = useMemo(() => {
    if (!selectedMatrixWeek) return null;
    return matrixByWeek.find(w => w.week === selectedMatrixWeek);
  }, [matrixByWeek, selectedMatrixWeek]);

  const secretaryByPathology = useMemo(() => {
    const map = new Map<string, { count: number; newPatients: number; reconsultations: number }>();
    consultations.forEach(c => {
      const key = (c.diagnosis || c.reasonForConsultation || 'Sin diagnóstico').trim() || 'Sin diagnóstico';
      const current = map.get(key) || { count: 0, newPatients: 0, reconsultations: 0 };
      current.count += 1;
      if (c.consultationType === 'Nueva') current.newPatients += 1;
      else current.reconsultations += 1;
      map.set(key, current);
    });
    return Array.from(map.entries()).map(([name, stats]) => ({ name, ...stats })).sort((a, b) => b.count - a.count);
  }, [consultations]);

  const consultationBySpecialty = useMemo(() => {
    const map = new Map<string, { specialty: string; newCount: number; reCount: number }>();
    consultations.forEach(c => {
      const specialty = (c.doctorSpecialty || c.reasonForConsultation || 'Sin especialidad').trim() || 'Sin especialidad';
      const current = map.get(specialty) || { specialty, newCount: 0, reCount: 0 };
      if (c.consultationType === 'Nueva') current.newCount += 1;
      else current.reCount += 1;
      map.set(specialty, current);
    });
    return Array.from(map.values()).sort((a, b) => (b.newCount + b.reCount) - (a.newCount + a.reCount));
  }, [consultations]);

  const medicineStats = useMemo(() => {
    const totalItems = prescriptionItems.reduce((acc, item) => acc + (item.quantity || 1), 0);
    const externalItems = prescriptionItems.filter(i => i.isExternal).reduce((acc, item) => acc + (item.quantity || 1), 0);
    const internalItems = totalItems - externalItems;

    const moleculeMap = new Map<string, number>();
    const medMap = new Map<string, number>();
    const internalMedMap = new Map<string, number>();
    const externalMedMap = new Map<string, number>();
    const providerMap = new Map<string, number>();
    const doctorMap = new Map<string, number>();

    prescriptionItems.forEach(item => {
      const qty = item.quantity || 1;
      const nameKey = item.name || 'Sin nombre';
      medMap.set(nameKey, (medMap.get(nameKey) || 0) + qty);

      if (item.isExternal) {
        externalMedMap.set(nameKey, (externalMedMap.get(nameKey) || 0) + qty);
      } else {
        internalMedMap.set(nameKey, (internalMedMap.get(nameKey) || 0) + qty);
      }

      const moleculeKey = item.activeIngredient || 'No identificado';
      moleculeMap.set(moleculeKey, (moleculeMap.get(moleculeKey) || 0) + qty);

      const providerKey = item.provider || (item.isExternal ? 'Proveedor externo' : 'Inventario Humana');
      providerMap.set(providerKey, (providerMap.get(providerKey) || 0) + qty);

      const doctorKey = item.doctorName || 'Sin médico';
      doctorMap.set(doctorKey, (doctorMap.get(doctorKey) || 0) + qty);
    });

    const toSorted = (map: Map<string, number>) =>
      Array.from(map.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

    return {
      totalItems,
      externalItems,
      internalItems,
      molecules: toSorted(moleculeMap),
      medicines: toSorted(medMap),
      internalMedicines: toSorted(internalMedMap),
      externalMedicines: toSorted(externalMedMap),
      providers: toSorted(providerMap),
      doctors: toSorted(doctorMap)
    };
  }, [prescriptionItems]);

  // --- CALCULATION FOR SELECTED MEDICATION MODAL ---
  const selectedMedicationModalData = useMemo(() => {
    if (!selectedMedicationForModal) return [];
    
    const matched = prescriptionItems.filter(p => 
      p.name === selectedMedicationForModal.name && 
      p.isExternal === selectedMedicationForModal.isExternal
    );
    
    const docMap = new Map<string, number>();
    matched.forEach(item => {
      const docName = item.doctorName || 'Desconocido';
      docMap.set(docName, (docMap.get(docName) || 0) + 1); // Count incidences, not pill quantity
    });
    
    return Array.from(docMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [selectedMedicationForModal, prescriptionItems]);

  // --- DIAGNOSIS GROUPING FOR OVERVIEW TABLE ---
  // (Old keyword-based categorizeDiagnosis removed — replaced by the new helper
  // from utils/diagnosisCategorization.ts which is imported above. Keeping the
  // diagnosisTable logic but computing categories with the new system.)

  const diagnosisTable = useMemo(() => {
    const closedConsultations = getClosedConsultations(consultations);
    let CATEGORIES: string[] = [];
    
    if (diagnosisGroupBy === 'specialty') {
      const specSet = new Set<string>();
      closedConsultations.forEach(c => {
        if (c.doctorSpecialty) specSet.add(c.doctorSpecialty);
      });
      CATEGORIES = Array.from(specSet).sort();
      if (CATEGORIES.length === 0) CATEGORIES = ['Sin especialidad'];
    } else if (diagnosisGroupBy === 'doctor') {
      const docSet = new Set<string>();
      closedConsultations.forEach(c => {
        if (c.doctorName) docSet.add(c.doctorName);
      });
      CATEGORIES = Array.from(docSet).sort();
      if (CATEGORIES.length === 0) CATEGORIES = ['Sin doctor asignado'];
    }

    const TYPES: Array<'Nueva' | 'Reconsulta'> = ['Nueva', 'Reconsulta'];
    const isDoctorMode = diagnosisGroupBy === 'doctor';

    type RowData = {
      label: string;
      category: string;
      consultationType: string;
      count: number;
      pctPharmacy: number;
      pctExams: number;
      pctReferral: number;
      totalMeds: number;
      internalMeds: number;
      pctInternal: number;
    };

    const rows: RowData[] = [];

    for (const cat of CATEGORIES) {
      for (const tipo of TYPES) {
        const matching = closedConsultations.filter(c => {
          if (c.consultationType !== tipo) return false;
          
          if (diagnosisGroupBy === 'specialty') {
            return (c.doctorSpecialty || 'Sin especialidad') === cat;
          } else {
            return (c.doctorName || 'Sin doctor asignado') === cat;
          }
        });
        
        const count = matching.length;
        if (count === 0) {
          rows.push({
            label: `${tipo === 'Nueva' ? 'Primera consulta' : 'Reconsulta'} ${cat}`,
            category: cat,
            consultationType: tipo,
            count: 0,
            pctPharmacy: 0,
            pctExams: 0,
            pctReferral: 0,
            totalMeds: 0,
            internalMeds: 0,
            pctInternal: 0
          });
          continue;
        }

        // % Farmacia = has at least 1 non-external prescription item
        const withPharmacy = matching.filter(c =>
          (c.prescription || []).some(p => !p.isExternal)
        ).length;

        // % Exámenes = cualquier examen diagnóstico (sueltos, grupos, resonancia o EEG)
        const withExams = matching.filter(consultationHasDiagnosticExams).length;

        // % Referencia interna = has specialtyReferrals with content
        const withReferral = matching.filter(c =>
          (c.specialtyReferrals || []).length > 0
        ).length;

        // Medication counts (only meaningful in doctor mode)
        let totalMeds = 0;
        let internalMeds = 0;
        if (isDoctorMode) {
          matching.forEach(c => {
            (c.prescription || []).forEach(p => {
              totalMeds += 1;
              if (!p.isExternal) internalMeds += 1;
            });
          });
        }
        const pctInternal = totalMeds > 0 ? Math.round((internalMeds / totalMeds) * 100) : 0;

        rows.push({
          label: `${tipo === 'Nueva' ? 'Primera consulta' : 'Reconsulta'} ${cat}`,
          category: cat,
          consultationType: tipo,
          count,
          pctPharmacy: Math.round((withPharmacy / count) * 100),
          pctExams: Math.round((withExams / count) * 100),
          pctReferral: Math.round((withReferral / count) * 100),
          totalMeds,
          internalMeds,
          pctInternal
        });
      }
    }

    // Totals
    const totalCount = rows.reduce((acc, r) => acc + r.count, 0);
    const totalWithPharmacy = closedConsultations.filter(c =>
      (c.prescription || []).some(p => !p.isExternal)
    ).length;
    const totalWithExams = closedConsultations.filter(consultationHasDiagnosticExams).length;
    const totalWithReferral = closedConsultations.filter(c =>
      (c.specialtyReferrals || []).length > 0
    ).length;

    const totalMedsAll = rows.reduce((acc, r) => acc + r.totalMeds, 0);
    const internalMedsAll = rows.reduce((acc, r) => acc + r.internalMeds, 0);
    const pctInternalAll = totalMedsAll > 0 ? Math.round((internalMedsAll / totalMedsAll) * 100) : 0;

    return {
      rows,
      totals: {
        count: totalCount,
        pctPharmacy: totalCount > 0 ? Math.round((totalWithPharmacy / totalCount) * 100) : 0,
        pctExams: totalCount > 0 ? Math.round((totalWithExams / totalCount) * 100) : 0,
        pctReferral: totalCount > 0 ? Math.round((totalWithReferral / totalCount) * 100) : 0,
        totalMeds: totalMedsAll,
        internalMeds: internalMedsAll,
        pctInternal: pctInternalAll
      }
    };
  }, [consultations, diagnosisGroupBy]);

  // --- CLINIC CAPACITY USAGE ---
  // Helper to get array of dates between start and end
  const getDatesInRange = (start: Date, end: Date) => {
    const dates: Date[] = [];
    const cursor = new Date(start);
    cursor.setHours(0, 0, 0, 0);
    const endDay = new Date(end);
    endDay.setHours(23, 59, 59, 999);
    while (cursor <= endDay) {
      dates.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return dates;
  };

  const toDateKey = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const clinicCapacity = useMemo(() => {
    const dates = getDatesInRange(range.start, range.end);
    let contractedMinutes = 0;

    // Create a fast lookup map for explicit schedules: schedulesMap[doctorId][dateKey]
    const schedulesMap: Record<string, Record<string, DoctorDaySchedule>> = {};
    doctorSchedules.forEach(ds => {
      if (!schedulesMap[ds.doctorId]) schedulesMap[ds.doctorId] = {};
      schedulesMap[ds.doctorId][ds.date] = ds;
    });

    doctors.forEach(doc => {
      dates.forEach(d => {
        const dateKey = toDateKey(d);
        const override = schedulesMap[doc.uid]?.[dateKey];

        if (override) {
          if (override.mode === 'available' && override.startTime && override.endTime) {
            const [sh, sm] = override.startTime.split(':').map(Number);
            const [eh, em] = override.endTime.split(':').map(Number);
            const minutes = (eh * 60 + em) - (sh * 60 + sm);
            if (minutes > 0) contractedMinutes += minutes;
          }
        } else if (doc.weeklySchedule) {
          const jsDay = d.getDay(); // 0 = Sunday, 6 = Saturday
          const wsRule = doc.weeklySchedule[jsDay];
          if (wsRule && wsRule.mode === 'available' && wsRule.startTime && wsRule.endTime) {
            const [sh, sm] = wsRule.startTime.split(':').map(Number);
            const [eh, em] = wsRule.endTime.split(':').map(Number);
            const minutes = (eh * 60 + em) - (sh * 60 + sm);
            if (minutes > 0) contractedMinutes += minutes;
          }
        }
      });
    });

    // Attended minutes: fixed standard per consultation
    const attendedMinutes = consultations.reduce((acc, c) => {
      return acc + (c.consultationType === 'Nueva' ? 60 : 30);
    }, 0);

    const percentage = contractedMinutes > 0 ? (attendedMinutes / contractedMinutes) * 100 : 0;

    return {
      contractedHours: (contractedMinutes / 60),
      attendedHours: (attendedMinutes / 60),
      percentage: Math.min(percentage, 100)
    };
  }, [doctors, doctorSchedules, consultations, range]);

  // --- CAPACITY BY DOCTOR ---
  const capacityByDoctor = useMemo(() => {
    const dates = getDatesInRange(range.start, range.end);
    type DoctorCapacity = { name: string; uid: string; specialty: string; contractedMin: number; attendedMin: number; newCount: number; reCount: number };
    
    const docStats = new Map<string, DoctorCapacity>();

    const schedulesMap: Record<string, Record<string, DoctorDaySchedule>> = {};
    doctorSchedules.forEach(ds => {
      if (!schedulesMap[ds.doctorId]) schedulesMap[ds.doctorId] = {};
      schedulesMap[ds.doctorId][ds.date] = ds;
    });

    doctors.forEach(doc => {
      let docContractedMin = 0;
      
      dates.forEach(d => {
        const dateKey = toDateKey(d);
        const override = schedulesMap[doc.uid]?.[dateKey];

        if (override) {
          if (override.mode === 'available' && override.startTime && override.endTime) {
            const [sh, sm] = override.startTime.split(':').map(Number);
            const [eh, em] = override.endTime.split(':').map(Number);
            const minutes = (eh * 60 + em) - (sh * 60 + sm);
            if (minutes > 0) docContractedMin += minutes;
          }
        } else if (doc.weeklySchedule) {
          const jsDay = d.getDay();
          const wsRule = doc.weeklySchedule[jsDay];
          if (wsRule && wsRule.mode === 'available' && wsRule.startTime && wsRule.endTime) {
            const [sh, sm] = wsRule.startTime.split(':').map(Number);
            const [eh, em] = wsRule.endTime.split(':').map(Number);
            const minutes = (eh * 60 + em) - (sh * 60 + sm);
            if (minutes > 0) docContractedMin += minutes;
          }
        }
      });

      docStats.set(doc.uid, {
        name: doc.name || doc.uid,
        uid: doc.uid,
        specialty: doc.specialty || doc.specialties?.[0] || 'Sin especialidad',
        contractedMin: docContractedMin,
        attendedMin: 0,
        newCount: 0,
        reCount: 0
      });
    });

    consultations.forEach(c => {
      if (!c.doctorId) return;
      let stats = docStats.get(c.doctorId);
      if (!stats) {
        stats = {
          name: c.doctorName || c.doctorId,
          uid: c.doctorId,
          specialty: c.doctorSpecialty || 'Sin especialidad',
          contractedMin: 0,
          attendedMin: 0,
          newCount: 0,
          reCount: 0
        };
        docStats.set(c.doctorId, stats);
      }
      const min = c.consultationType === 'Nueva' ? 60 : 30;
      stats.attendedMin += min;
      if (c.consultationType === 'Nueva') stats.newCount++;
      else stats.reCount++;
    });

    return Array.from(docStats.values())
      .filter(d => d.contractedMin > 0 || d.attendedMin > 0)
      .sort((a, b) => b.attendedMin - a.attendedMin);
  }, [doctors, doctorSchedules, consultations, range]);

  // --- PHARMACY UTILIZATION BY DOCTOR ---
  const pharmacyUtilizationByDoctor = useMemo(() => {
    type PharmacyStats = { name: string; uid: string; newCount: number; newWithPharmacy: number; reCount: number; reWithPharmacy: number };
    const docStats = new Map<string, PharmacyStats>();

    doctors.forEach(doc => {
      docStats.set(doc.uid, {
        name: doc.name || doc.uid,
        uid: doc.uid,
        newCount: 0,
        newWithPharmacy: 0,
        reCount: 0,
        reWithPharmacy: 0
      });
    });

    consultations.forEach(c => {
      if (!c.doctorId || (c.status !== 'finished' && c.status !== 'delivered')) return;
      let stats = docStats.get(c.doctorId);
      if (!stats) {
        stats = {
          name: c.doctorName || c.doctorId,
          uid: c.doctorId,
          newCount: 0,
          newWithPharmacy: 0,
          reCount: 0,
          reWithPharmacy: 0
        };
        docStats.set(c.doctorId, stats);
      }

      const hasPharmacy = (c.prescription || []).some(p => !p.isExternal);
      
      if (c.consultationType === 'Nueva') {
        stats.newCount++;
        if (hasPharmacy) stats.newWithPharmacy++;
      } else if (c.consultationType === 'Reconsulta') {
        stats.reCount++;
        if (hasPharmacy) stats.reWithPharmacy++;
      }
    });

    return Array.from(docStats.values())
      .filter(d => capacityByDoctor.some(c => c.uid === d.uid))
      .sort((a, b) => {
        const ca = capacityByDoctor.find(c => c.uid === a.uid);
        const cb = capacityByDoctor.find(c => c.uid === b.uid);
        return (cb?.attendedMin || 0) - (ca?.attendedMin || 0);
      });
  }, [doctors, consultations, capacityByDoctor]);

  // Compute diagnosis category for each doctor based on their first non-empty diagnosis
  useEffect(() => {
    const computeDoctorCategories = async () => {
      const map = new Map<string, CategorizationResult>();
      for (const doc of capacityByDoctor) {
        const docCons = consultations.filter(c => c.doctorName === doc.name);
        for (const c of docCons) {
          if (c.diagnosis && c.diagnosis.trim()) {
            const cat = await categorizeDiagnosis(c.diagnosis, pathologies);
            map.set(doc.name, cat);
            break;
          }
        }
      }
      setDoctorDiagnosisCategories(map);
    };
    if (capacityByDoctor.length > 0 && pathologies.length > 0) {
      computeDoctorCategories();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capacityByDoctor, pathologies, consultations.length]);

  // --- QUALITY DATA WITH SEVERITY ---
  const qualityData = useMemo(() => {
    const items = arrivedPatients.map(({ appointment, patient }) => {
      const missing = patient ? getMissingFields(patient) : ['Sin datos de paciente'];
      const severity: 'critical' | 'alert' | 'ok' = missing.length >= 3 ? 'critical' : missing.length >= 1 ? 'alert' : 'ok';
      const age = patient?.age ?? getAgeFromBirthDate(patient?.birthDate);
      const dpi = age !== undefined && age < 18 ? '000' : (patient?.dpi || '—');
      const registeredBy = patient?.creatorName || patient?.createdByEmail || '—';
      return { appointment, patient, missing, severity, age, dpi, registeredBy };
    });

    const critical = items.filter(i => i.severity === 'critical').length;
    const alert = items.filter(i => i.severity === 'alert').length;
    const ok = items.filter(i => i.severity === 'ok').length;

    // Unique operators list
    const operators = Array.from(new Set(items.map(i => i.registeredBy).filter(r => r !== '—'))).sort();

    // Apply both filters
    let filtered = qualitySeverityFilter === 'all' ? items : items.filter(i => i.severity === qualitySeverityFilter);
    if (qualityOperatorFilter) {
      filtered = filtered.filter(i => i.registeredBy === qualityOperatorFilter);
    }

    return { items: filtered, allItems: items, critical, alert, ok, total: items.length, operators };
  }, [arrivedPatients, qualitySeverityFilter, qualityOperatorFilter]);

  // --- FILTERED MEDICINE STATS BY DOCTOR/SPECIALTY/MOLECULE ---
  const filteredPrescriptionItems = useMemo(() => {
    let items = prescriptionItems;
    if (medFilterDoctor) {
      items = items.filter(p => p.doctorId === medFilterDoctor);
    }
    if (medFilterSpecialty) {
      const doctorIdsInSpecialty = doctors
        .filter(d => (d.specialty === medFilterSpecialty) || (d.specialties || []).includes(medFilterSpecialty))
        .map(d => d.uid);
      items = items.filter(p => p.doctorId && doctorIdsInSpecialty.includes(p.doctorId));
    }
    if (medFilterMolecule) {
      items = items.filter(p => p.activeIngredient === medFilterMolecule);
    }
    return items;
  }, [prescriptionItems, medFilterDoctor, medFilterSpecialty, medFilterMolecule, doctors]);

  // --- MOLECULE OVERLAP REACTIVO A FILTROS ---
  useEffect(() => {
    if (allCatalogMeds.length === 0) return;
    setMoleculeOverlap(findMoleculeOverlapsFromPrescriptions(filteredPrescriptionItems, allCatalogMeds));
  }, [filteredPrescriptionItems, allCatalogMeds]);

  // --- NORMALIZATION MAP ---
  const normMap = useMemo(() => buildNormalizationMap(normRules), [normRules]);
  const activeIngredientMap = useMemo(() => buildActiveIngredientMap(normRules), [normRules]);

  // --- CALCULATION FOR MOLECULE BRANDS MODAL ---
  const selectedMoleculeBrands = useMemo(() => {
    if (!selectedMoleculeForModal) return { internal: [] as Array<{name: string; count: number; providers: string[]}>, external: [] as Array<{name: string; count: number; providers: string[]}>, total: 0 };

    const matched = filteredPrescriptionItems.filter(item => {
      const key = normalizeText(item.name || '');
      const ai = activeIngredientMap.get(key) || item.activeIngredient;
      return ai === selectedMoleculeForModal;
    });

    const internalMap = new Map<string, { name: string; count: number; providers: Set<string> }>();
    const externalMap = new Map<string, { name: string; count: number; providers: Set<string> }>();

    matched.forEach(item => {
      const name = item.name || 'Sin marca';
      const target = item.isExternal ? externalMap : internalMap;
      const current = target.get(name) || { name, count: 0, providers: new Set<string>() };
      current.count += 1;
      if (item.provider) current.providers.add(item.provider);
      target.set(name, current);
    });

    const sortBrands = (map: Map<string, { name: string; count: number; providers: Set<string> }>) =>
      Array.from(map.values())
        .map(b => ({ name: b.name, count: b.count, providers: Array.from(b.providers) }))
        .sort((a, b) => b.count - a.count);

    return {
      internal: sortBrands(internalMap),
      external: sortBrands(externalMap),
      total: matched.length
    };
  }, [selectedMoleculeForModal, filteredPrescriptionItems, activeIngredientMap]);

  // --- CALCULATION FOR MOLECULE DOCTORS MODAL ---
  const selectedMoleculeDoctors = useMemo(() => {
    if (!selectedMoleculeForModal) return [] as Array<{ doctorId: string; doctorName: string; specialty: string; count: number }>;

    const matched = filteredPrescriptionItems.filter(item => {
      const key = normalizeText(item.name || '');
      const ai = activeIngredientMap.get(key) || item.activeIngredient;
      return ai === selectedMoleculeForModal;
    });

    const doctorMap = new Map<string, { doctorId: string; doctorName: string; specialty: string; count: number }>();
    matched.forEach(item => {
      if (!item.doctorId) return;
      const existing = doctorMap.get(item.doctorId);
      if (existing) {
        existing.count += 1;
      } else {
        const docProfile = doctors.find(d => d.uid === item.doctorId);
        doctorMap.set(item.doctorId, {
          doctorId: item.doctorId,
          doctorName: item.doctorName || docProfile?.name || 'Desconocido',
          specialty: docProfile?.specialty || docProfile?.specialties?.join(', ') || '',
          count: 1
        });
      }
    });

    return Array.from(doctorMap.values()).sort((a, b) => b.count - a.count);
  }, [selectedMoleculeForModal, filteredPrescriptionItems, activeIngredientMap, doctors]);

  const filteredMedicineStats = useMemo(() => {
    const medMap = new Map<string, number>();
    const internalMedMap = new Map<string, number>();
    const externalMedMap = new Map<string, number>();
    const moleculeMap = new Map<string, number>();
    const providerMap = new Map<string, number>();
    const doctorMap = new Map<string, number>();
    let externalItems = 0;
    let internalItems = 0;

    filteredPrescriptionItems.forEach(item => {
      // Apply normalization to the medicine name
      const rawName = item.name || 'Sin nombre';
      const name = normalizeWithMap(rawName, normMap);
      medMap.set(name, (medMap.get(name) || 0) + 1);

      if (item.isExternal) {
        externalItems++;
        externalMedMap.set(name, (externalMedMap.get(name) || 0) + 1);
      } else {
        internalItems++;
        internalMedMap.set(name, (internalMedMap.get(name) || 0) + 1);
      }

      const aiMolecule = activeIngredientMap.get(name) || item.activeIngredient;
      if (aiMolecule) {
        moleculeMap.set(aiMolecule, (moleculeMap.get(aiMolecule) || 0) + 1);
      }
      if (item.provider) {
        providerMap.set(item.provider, (providerMap.get(item.provider) || 0) + 1);
      }
      if (item.doctorName) {
        doctorMap.set(item.doctorName, (doctorMap.get(item.doctorName) || 0) + 1);
      }
    });

    const toSorted = (map: Map<string, number>) =>
      Array.from(map.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);

    return {
      totalItems: filteredPrescriptionItems.length,
      externalItems,
      internalItems,
      molecules: toSorted(moleculeMap),
      medicines: toSorted(medMap),
      internalMedicines: toSorted(internalMedMap),
      externalMedicines: toSorted(externalMedMap),
      providers: toSorted(providerMap),
      doctors: toSorted(doctorMap)
    };
  }, [filteredPrescriptionItems, normMap]);

  // --- DUPLICATE DETECTION ---
  const duplicateClusters = useMemo(() => {
    // Use raw (un-normalized) medicine stats for detection
    const rawMedMap = new Map<string, number>();
    filteredPrescriptionItems.forEach(item => {
      const name = item.name || 'Sin nombre';
      rawMedMap.set(name, (rawMedMap.get(name) || 0) + 1);
    });
    const medNames = Array.from(rawMedMap.entries()).map(([name, count]) => ({ name, count }));
    return detectDuplicateClusters(medNames, normRules);
  }, [filteredPrescriptionItems, normRules]);

  // Specialties list for filter dropdown
  const specialtiesList = useMemo(() => {
    const set = new Set<string>();
    doctors.forEach(d => {
      if (d.specialty) set.add(d.specialty);
      (d.specialties || []).forEach(s => set.add(s));
    });
    return Array.from(set).sort();
  }, [doctors]);

  const moleculesList = useMemo(() => {
    const set = new Set<string>();
    prescriptionItems.forEach(item => {
      const key = normalizeText(item.name || '');
      const ai = activeIngredientMap.get(key) || item.activeIngredient;
      if (ai) set.add(ai);
    });
    return Array.from(set).sort();
  }, [prescriptionItems, activeIngredientMap]);

  // --- QUALITY CONTROL DASHBOARD METRICS ---
  const qualityControlMetrics = useMemo(() => {
    // Filtro por especialidad seleccionada (G1)
    const matchesFilter = (c: Consultation): boolean => {
      if (qualitySpecialtyFilter === 'all') return true;
      if (qualitySpecialtyFilter === 'neurologia_general') {
        return isGeneralNeurology((c as any).doctorSpecialty);
      }
      const s = normalizeSpecialty((c as any).doctorSpecialty);
      return s.includes(qualitySpecialtyFilter);
    };
    const periodConsultations = consultations.filter(matchesFilter);
    const filteredConsultations = periodConsultations.filter(c => c.status === 'finished' || c.status === 'delivered');
    const total = filteredConsultations.length || 1;
    const withPrescription = filteredConsultations.filter(c => c.prescription && c.prescription.length > 0).length;
    const withDiagnosticExams = filteredConsultations.filter(consultationHasDiagnosticExams).length;
    const withSpecialistReferrals = filteredConsultations.filter(c => c.specialtyReferrals && c.specialtyReferrals.length > 0).length;
    const unfinished = periodConsultations.filter(c => c.status !== 'finished' && c.status !== 'delivered').length;
    const totalDuplicateClusters = duplicateClusters.length;
    const resolvedClusters = duplicateClusters.filter(c => c.hasRule).length;
    const duplicateResolutionRate = totalDuplicateClusters > 0 ? (resolvedClusters / totalDuplicateClusters) * 100 : 100;
    const dataQualityRate = qualityData.total > 0 ? (qualityData.ok / qualityData.total) * 100 : 100;

    // Métricas separadas: especialidades objetivo vs las demás
    const isTarget = (c: Consultation) => isTargetSpecialty((c as any).doctorSpecialty);
    const targetConsultations = filteredConsultations.filter(isTarget);
    const generalNeurologyConsultations = filteredConsultations.filter(c => isGeneralNeurology((c as any).doctorSpecialty));
    const otherConsultations = filteredConsultations.filter(c => !isTarget(c) && !isGeneralNeurology((c as any).doctorSpecialty));
    const rateOf = (list: Consultation[], pred: (c: Consultation) => boolean) =>
      list.length > 0 ? (list.filter(pred).length / list.length) * 100 : 0;
    const splitRates = (list: Consultation[]) => ({
      total: list.length,
      prescriptionRate: rateOf(list, c => !!(c.prescription && c.prescription.length > 0)),
      diagnosticExamRate: rateOf(list, consultationHasDiagnosticExams),
      specialistReferralRate: rateOf(list, c => !!(c.specialtyReferrals && c.specialtyReferrals.length > 0)),
    });

    return {
      closedCount: filteredConsultations.length,
      withPrescription,
      withDiagnosticExams,
      withSpecialistReferrals,
      unfinished,
      prescriptionRate: (withPrescription / total) * 100,
      diagnosticExamRate: (withDiagnosticExams / total) * 100,
      specialistReferralRate: (withSpecialistReferrals / total) * 100,
      duplicateResolutionRate,
      dataQualityRate,
      target: splitRates(targetConsultations),
      generalNeurology: splitRates(generalNeurologyConsultations),
      other: splitRates(otherConsultations),
      targetBySpecialty: [
        { key: 'epilepsia', label: 'Epilepsia' },
        { key: 'parkinson', label: 'Parkinson' },
        { key: 'dolor', label: 'Dolor Agudo' },
        { key: 'tumor', label: 'Tumores Cerebrales' },
      ].map(({ key, label }) => {
        const list = filteredConsultations.filter(c => {
          const s = ((c as any).doctorSpecialty || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          return s.includes(key);
        });
        return {
          label,
          count: list.length,
          percentage: total > 0 ? (list.length / total) * 100 : 0,
        };
      }),
      totalDuplicateClusters,
      resolvedClusters,
    };
  }, [consultations, unfinishedConsultationsList, duplicateClusters, qualityData, qualitySpecialtyFilter]);

  // Datos para el gráfico Semana ISO (J2) — filtrable por especialidad objetivo/general
  const isoChartData = useMemo(() => {
    const matchesView = (c: Consultation): boolean => {
      if (isoChartView === 'all') return true;
      if (isoChartView === 'neurologia_general') return isGeneralNeurology((c as any).doctorSpecialty);
      return normalizeSpecialty((c as any).doctorSpecialty).includes(isoChartView);
    };
    const filtered = consultations.filter(matchesView);
    const byWeek = new Map<string, number>();
    filtered.forEach(c => {
      const d = new Date(c.date || Date.now());
      const week = getIsoWeekKey(d);
      byWeek.set(week, (byWeek.get(week) || 0) + 1);
    });
    return Array.from(byWeek.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([week, count]) => ({ week, count }));
  }, [consultations, isoChartView]);

  const selectedDoctor = useMemo(() => doctors.find(d => d.uid === selectedDoctorId), [doctors, selectedDoctorId]);

  const doctorStats = useMemo(() => {
    const doctorNameFallback = selectedDoctor?.name;
    const matchesSelectedDoctor = (doctorId?: string, doctorName?: string) =>
      doctorId === selectedDoctorId || (!doctorId && !!doctorNameFallback && doctorName === doctorNameFallback);
    const doctorConsultations = consultations.filter(c => matchesSelectedDoctor(c.doctorId, c.doctorName));
    const doctorAppointments = appointments.filter(a => matchesSelectedDoctor(a.doctorId, a.doctorName));
    const finishedConsultations = doctorConsultations.filter(c => c.status === 'finished' || c.status === 'delivered');
    const abandonedCount = doctorConsultations.filter(c => c.status === 'abandoned').length;
    const totalConsultations = finishedConsultations.length;
    const newConsultations = finishedConsultations.filter(c => c.consultationType === 'Nueva').length;
    const reConsultations = finishedConsultations.filter(c => c.consultationType === 'Reconsulta').length;

    type WeekEntry = {
      consultation: any;
      appointment: Appointment | undefined;
      realMinutes: number | null;
      estimatedMinutes: number;
      billableMinutes: number;
      isAbandoned: boolean;
      isOverTime: boolean;
      isAtypical: boolean;
      extraMinutes: number;
      extraCounted: boolean;
    };
    type WeekData = {
      billableMinutes: number;
      realMinutes: number;
      estimatedMinutes: number;
      entries: WeekEntry[];
    };

    const weeklyData = new Map<string, WeekData>();

    // Process finished consultations (real time tracking)
    finishedConsultations.forEach(cons => {
      const start = new Date(cons.date);
      const weekKey = getIsoWeekKey(start);
      const appt = doctorAppointments.find(a => a.id === cons.appointmentId);
      const estimated = appt ? getAppointmentDurationMinutes(appt) : (cons.consultationType === 'Nueva' ? 60 : 30);
      const real = getRealDurationMinutes(cons, appt);
      const billable = getBillableMinutes(cons, appt);
      const isOverTime = real !== null && real > estimated;
      const isAtypical = real !== null && real < 2;
      const extraMinutes = real !== null ? getExtraMinutes(real, estimated) : 0;
      const extraCounted = (appt as any)?.extraTimeCounted === true;

      const current = weeklyData.get(weekKey) || { billableMinutes: 0, realMinutes: 0, estimatedMinutes: 0, entries: [] };
      current.billableMinutes += billable;
      current.realMinutes += real || 0;
      current.estimatedMinutes += estimated;
      current.entries.push({
        consultation: cons,
        appointment: appt,
        realMinutes: real,
        estimatedMinutes: estimated,
        billableMinutes: billable,
        isAbandoned: false,
        isOverTime,
        isAtypical,
        extraMinutes,
        extraCounted
      });
      weeklyData.set(weekKey, current);
    });

    // Process abandoned consultations (show in list but don't count)
    doctorConsultations.filter(c => c.status === 'abandoned').forEach(cons => {
      const start = new Date(cons.date);
      const weekKey = getIsoWeekKey(start);
      const appt = doctorAppointments.find(a => a.id === cons.appointmentId);
      const estimated = appt ? getAppointmentDurationMinutes(appt) : (cons.consultationType === 'Nueva' ? 60 : 30);

      const current = weeklyData.get(weekKey) || { billableMinutes: 0, realMinutes: 0, estimatedMinutes: 0, entries: [] };
      current.entries.push({
        consultation: cons,
        appointment: appt,
        realMinutes: null,
        estimatedMinutes: estimated,
        billableMinutes: 0,
        isAbandoned: true,
        isOverTime: false,
        isAtypical: false,
        extraMinutes: 0,
        extraCounted: false
      });
      weeklyData.set(weekKey, current);
    });

    const activeWeeks = Array.from(weeklyData.values()).filter(data =>
      data.entries.some(entry => !entry.isAbandoned)
    ).length || 1;
    const totalBillableMinutes = Array.from(weeklyData.values()).reduce((acc, val) => acc + val.billableMinutes, 0);
    const avgWeeklyMinutes = totalBillableMinutes / activeWeeks;
    const avgWeeklyHours = avgWeeklyMinutes / 60;

    // --- Contracted hours (from schedule for this doctor) ---
    const selectedDoc = doctors.find(d => d.uid === selectedDoctorId);
    const dates = getDatesInRange(range.start, range.end);
    const docSchedulesMap: Record<string, DoctorDaySchedule> = {};
    doctorSchedules.forEach(ds => {
      if (ds.doctorId === selectedDoctorId) docSchedulesMap[ds.date] = ds;
    });
    let contractedMinutes = 0;
    dates.forEach(d => {
      const dateKey = toDateKey(d);
      const override = docSchedulesMap[dateKey];
      if (override) {
        if (override.mode === 'available' && override.startTime && override.endTime) {
          const [sh, sm] = override.startTime.split(':').map(Number);
          const [eh, em] = override.endTime.split(':').map(Number);
          const min = (eh * 60 + em) - (sh * 60 + sm);
          if (min > 0) contractedMinutes += min;
        }
      } else if (selectedDoc?.weeklySchedule) {
        const jsDay = d.getDay();
        const wsRule = selectedDoc.weeklySchedule[jsDay];
        if (wsRule && wsRule.mode === 'available' && wsRule.startTime && wsRule.endTime) {
          const [sh, sm] = wsRule.startTime.split(':').map(Number);
          const [eh, em] = wsRule.endTime.split(':').map(Number);
          const min = (eh * 60 + em) - (sh * 60 + sm);
          if (min > 0) contractedMinutes += min;
        }
      }
    });
    const attendedHours = totalBillableMinutes / 60;
    const contractedHours = contractedMinutes / 60;
    const utilizationPct = contractedHours > 0 ? Math.min((attendedHours / contractedHours) * 100, 100) : 0;

    const doctorPrescriptionItems = prescriptionItems.filter(i => i.doctorId === selectedDoctorId);
    const medMap = new Map<string, number>();
    doctorPrescriptionItems.forEach(item => {
      const qty = item.quantity || 1;
      medMap.set(item.name, (medMap.get(item.name) || 0) + qty);
    });
    const sortedMeds = Array.from(medMap.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

    const externalCount = doctorPrescriptionItems.filter(i => i.isExternal).length;
    const internalCount = doctorPrescriptionItems.filter(i => !i.isExternal).length;
    const totalPrescriptionCount = externalCount + internalCount;
    const inventoryPct = totalPrescriptionCount > 0 ? (internalCount / totalPrescriptionCount) * 100 : 0;
    const externalPct = totalPrescriptionCount > 0 ? (externalCount / totalPrescriptionCount) * 100 : 0;

    // Control de tiempo: normal, extra y total (fuente: checkedInAt/checkedOutAt)
    let totalElapsedMinutes = 0;
    let totalNormalMinutes = 0;
    let totalExtraMinutes = 0;
    let includedExtraMinutes = 0;
    let checkedInCount = 0;
    const timeControlDetails: Array<{
      appointmentId: string;
      patientName: string;
      checkedInAt?: number;
      checkedInBy?: string;
      checkedOutAt?: number;
      checkedOutBy?: string;
      autoCheckedOut?: boolean;
      timeCounted?: boolean;
      elapsed: number | null;
      estimated: number;
      extraMinutes: number;
      extraCounted: boolean;
    }> = [];
    const noCheckInList: Array<{
      appointmentId: string;
      patientName: string;
      date: string;
      status: string;
      doctorName: string;
    }> = [];

    finishedConsultations.forEach(cons => {
      const appt = doctorAppointments.find(a => a.id === cons.appointmentId);
      const elapsed = getRealDurationMinutes(cons, appt);
      if (elapsed === null) {
        // Sin registro de tiempo — agregar a la lista de "sin ingreso"
        if (appt) {
          noCheckInList.push({
            appointmentId: appt.id || '',
            patientName: appt.patientName || 'Sin nombre',
            date: appt.date ? new Date(appt.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' }) : 'N/A',
            status: appt.status || 'N/A',
            doctorName: appt.doctorName || 'N/A',
          });
        }
        return;
      }
      checkedInCount++;
      const estimated = appt ? getAppointmentDurationMinutes(appt) : (cons.consultationType === 'Nueva' ? 60 : 30);
      const isCounted = (appt as any)?.timeCounted !== false;
      const isAuto = (appt as any)?.autoCheckedOut === true;
      const extraMinutes = getExtraMinutes(elapsed, estimated);
      const extraCounted = (appt as any)?.extraTimeCounted === true;

      // Solo sumar a los totales si el administrador/doctor decidió contabilizar.
      // En auto-cerradas se cuenta solo hasta el fin estimado (sin hora extra).
      if (isCounted) {
        const countedMinutes = isAuto ? Math.min(elapsed, estimated) : elapsed;
        totalElapsedMinutes += countedMinutes;
        totalNormalMinutes += getNormalMinutes(countedMinutes, estimated);
        totalExtraMinutes += isAuto ? 0 : extraMinutes;
        if (!isAuto && extraCounted) includedExtraMinutes += extraMinutes;
      }

      timeControlDetails.push({
        appointmentId: appt?.id || '',
        patientName: appt?.patientName || cons.patientName || 'Sin nombre',
        checkedInAt: (appt as any)?.checkedInAt,
        checkedInBy: (appt as any)?.checkedInBy,
        checkedOutAt: (appt as any)?.checkedOutAt,
        checkedOutBy: (appt as any)?.checkedOutBy,
        autoCheckedOut: (appt as any)?.autoCheckedOut,
        timeCounted: (appt as any)?.timeCounted !== false,
        elapsed,
        estimated,
        extraMinutes,
        extraCounted,
      });
    });

    return {
      totalConsultations,
      newConsultations,
      reConsultations,
      abandonedCount,
      avgWeeklyMinutes,
      avgWeeklyHours,
      activeWeeks,
      attendedHours,
      contractedHours,
      utilizationPct,
      weeklyStats: Array.from(weeklyData.entries()).map(([week, data]) => ({ week, ...data })).sort((a, b) => b.week.localeCompare(a.week)),
      topMeds: sortedMeds.slice(0, 5),
      leastMeds: sortedMeds.slice(-5).reverse(),
      externalCount,
      internalCount,
      totalPrescriptionCount,
      inventoryPct,
      externalPct,
      // Control de tiempo
      totalElapsedMinutes,
      totalNormalMinutes,
      totalExtraMinutes,
      includedExtraMinutes,
      checkedInCount,
      timeControlDetails,
      noCheckInList,
    };
  }, [appointments, consultations, prescriptionItems, selectedDoctorId, doctors, doctorSchedules, range, selectedDoctor]);

  const selectedDoctorWeekData = useMemo(() => {
    if (!selectedDoctorWeek) return null;
    return doctorStats.weeklyStats.find(w => w.week === selectedDoctorWeek) || null;
  }, [doctorStats.weeklyStats, selectedDoctorWeek]);

  const selectedMedicineStats = useMemo(() => {
    if (!selectedMedicineName) return null;
    const items = prescriptionItems.filter(i => {
      const rawName = i.name || 'Sin nombre';
      const normalized = normalizeWithMap(rawName, normMap);
      return normalized === selectedMedicineName;
    });
    const doctorMap = new Map<string, number>();
    const patientMap = new Map<string, number>();

    items.forEach(item => {
      const qty = item.quantity || 1;
      doctorMap.set(item.doctorName || 'Sin médico', (doctorMap.get(item.doctorName || 'Sin médico') || 0) + qty);
      // Note: We don't have patient name directly in prescriptionItems but we can get it from consultation if needed
      // but for now let's just use count of prescriptions
    });

    return {
      totalQty: items.reduce((acc, i) => acc + (i.quantity || 1), 0),
      prescriptionsCount: items.length,
      topDoctors: Array.from(doctorMap.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5)
    };
  }, [prescriptionItems, selectedMedicineName, normMap]);

  const pharmacyPrescriptionItems = useMemo(() => {
    const items: Array<PrescriptionItem & { doctorId?: string; doctorName?: string; activeIngredient?: string; provider?: string }> = [];
    pharmacyConsultations.forEach(c => {
      (c.prescription || []).forEach(item => {
        const key = normalizeText(item.name || '');
        const medInfo = medicineIndex.get(key);
        items.push({
          ...item,
          doctorId: c.doctorId,
          doctorName: c.doctorName,
          activeIngredient: medInfo?.activeIngredient,
          provider: medInfo?.provider
        });
      });
    });
    return items;
  }, [pharmacyConsultations, medicineIndex]);

  const pharmacyMatch: PharmacyMatchResult = useMemo(() => {
    if (!pharmacyRows.length) {
      return {
        totalSalesItems: 0,
        totalPrescriptionItems: 0,
        internalPrescriptionItems: 0,
        matchRate: 0,
        matched: [],
        soldOnly: [],
        prescribedOnly: [],
        totalDiscounts: 0,
        discountAmount: 0,
        patientBreakdown: [],
        completePrescriptionsCount: 0,
        completePrescriptionsRate: 0,
        prescriptionsWithInternalMeds: 0,
        totalConsultationsWithPrescription: 0,
        externalSalesDetected: [],
      };
    }
    return performPharmacyMatch(pharmacyRows, pharmacyConsultations, medicineIndex);
  }, [pharmacyRows, pharmacyConsultations, medicineIndex]);

  const unmatchedPrescribedProducts = useMemo(() => {
    const byProduct = new Map<string, { productName: string; quantity: number; patients: Set<string>; prescriptions: number }>();
    pharmacyMatch.prescribedOnly.forEach(item => {
      const productName = item.productName || 'Medicamento sin nombre';
      const entry = byProduct.get(productName) || { productName, quantity: 0, patients: new Set<string>(), prescriptions: 0 };
      entry.quantity += item.prescribedQuantity || 0;
      entry.patients.add(item.patientName || item.patientId || 'Paciente sin identificar');
      entry.prescriptions += 1;
      byProduct.set(productName, entry);
    });
    return Array.from(byProduct.values())
      .map(item => ({ ...item, patientCount: item.patients.size }))
      .sort((a, b) => b.quantity - a.quantity || a.productName.localeCompare(b.productName, 'es'));
  }, [pharmacyMatch.prescribedOnly]);

  const handleExportQuality = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Calidad Citas', { views: [{ showGridLines: false }] });
    sheet.columns = [{ width: 4 }, { width: 24 }, { width: 22 }, { width: 20 }, { width: 22 }, { width: 18 }];

    addWorkbookTitle(sheet, 'REPORTE DE CALIDAD: PACIENTES LLEGADOS A CITA', `Rango: ${startDate} a ${endDate}`);
    sheet.getRow(5).values = ['PACIENTE', 'DPI', 'EDAD', 'MÉDICO', 'ESTADO CITA'];
    applyHeaderStyle(sheet.getRow(5), 'FF0EA5E9');

    let rowIndex = 6;
    arrivedPatients.forEach(({ appointment, patient }) => {
      const age = patient?.age ?? getAgeFromBirthDate(patient?.birthDate);
      const maskedDpi = age !== undefined && age < 18 ? '000' : (patient?.dpi || '—');
      sheet.getRow(rowIndex).values = [
        appointment.patientName || patient?.fullName || 'Sin nombre',
        maskedDpi,
        age ?? '—',
        appointment.doctorName || '—',
        appointment.status
      ];
      rowIndex++;
    });

    await downloadWorkbook(workbook, `Reporte_Calidad_${startDate}_${endDate}.xlsx`);
  };

  const handleExportMatrix = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Resumen Semanal', { views: [{ showGridLines: false }] });
    sheet.columns = [
      { width: 15 }, // Semana
      { width: 18 }, // Casos Ingresados
      { width: 15 }, // Críticos
      { width: 15 }, // Alertas
      { width: 22 }, // Consultas Atendidas
      { width: 22 }  // Citas Agendadas
    ];

    addWorkbookTitle(sheet, 'MATRIZ DE CASOS POR SEMANA ISO', `Rango: ${startDate} a ${endDate}`);

    // KPIs en la parte superior
    sheet.getRow(4).values = ['RESUMEN DEL PERIODO'];
    sheet.getRow(4).font = { bold: true, size: 12 };
    sheet.getRow(5).values = ['Total Casos', 'Total Críticos', 'Total Alertas', 'Total Consultas'];
    sheet.getRow(6).values = [
      matrixByWeek.reduce((acc, w) => acc + w.total, 0),
      matrixByWeek.reduce((acc, w) => acc + w.critical, 0),
      matrixByWeek.reduce((acc, w) => acc + w.alert, 0),
      matrixByWeek.reduce((acc, w) => acc + w.consultations.length, 0)
    ];
    applyHeaderStyle(sheet.getRow(5), 'FF1D4ED8');

    // Tabla principal
    const headerRow = 8;
    sheet.getRow(headerRow).values = ['Semana ISO', 'Pacientes Reg.', 'Críticos', 'Alertas', 'Consultas Atend.', 'Citas Agendadas'];
    applyHeaderStyle(sheet.getRow(headerRow), 'FF1D4ED8');

    let rowIndex = headerRow + 1;
    matrixByWeek.forEach(week => {
      sheet.getRow(rowIndex).values = [
        week.week,
        week.total,
        week.critical,
        week.alert,
        week.consultations.length,
        week.appointments.length
      ];
      // Estilo condicional para críticos
      if (week.critical > 0) {
        sheet.getCell(`C${rowIndex}`).font = { color: { argb: 'FFFF0000' }, bold: true };
      }
      rowIndex++;
    });

    // Pestaña de DETALLE DE PACIENTES
    const detailSheet = workbook.addWorksheet('Detalle de Pacientes');
    detailSheet.columns = [
      { width: 15 }, // Semana
      { width: 35 }, // Paciente
      { width: 15 }, // DPI
      { width: 20 }, // Estado Calidad
      { width: 30 }  // Campos Faltantes
    ];
    detailSheet.getRow(1).values = ['DETALLE DE PACIENTES POR SEMANA'];
    detailSheet.getRow(1).font = { bold: true, size: 14 };
    detailSheet.getRow(3).values = ['Semana', 'Paciente', 'DPI', 'Estado', 'Campos Faltantes'];
    applyHeaderStyle(detailSheet.getRow(3), 'FF1D4ED8');

    let detailIdx = 4;
    matrixByWeek.forEach(week => {
      week.patients.forEach(p => {
        const missing = getMissingFields(p);
        const isMinor = p.birthDate ? (new Date().getFullYear() - new Date(p.birthDate).getFullYear() < 18) : false;
        detailSheet.getRow(detailIdx).values = [
          week.week,
          p.fullName,
          isMinor ? '000' : (p.dpi || '—'),
          missing.length >= 5 ? 'CRÍTICO' : missing.length >= 3 ? 'ALERTA' : 'OK',
          missing.join(', ')
        ];
        if (missing.length >= 5) detailSheet.getCell(`D${detailIdx}`).font = { color: { argb: 'FFFF0000' }, bold: true };
        detailIdx++;
      });
    });

    await downloadWorkbook(workbook, `Matriz_ISO_Detallada_${startDate}_${endDate}.xlsx`);
  };

  const handleExportSecretary = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Resumen Secretaría', { views: [{ showGridLines: false }] });
    sheet.columns = [
      { width: 35 }, // Especialidad / Patología
      { width: 18 }, // Nuevos
      { width: 18 }, // Reconsultas
      { width: 15 }  // Total
    ];

    addWorkbookTitle(sheet, 'REPORTE DE SECRETARÍA Y PATOLOGÍAS', `Rango: ${startDate} a ${endDate}`);

    // KPIs Superiores
    sheet.getRow(4).values = ['RESUMEN DE CONSULTAS'];
    sheet.getRow(4).font = { bold: true, size: 12 };
    sheet.getRow(5).values = ['Categoría', 'Cantidad', 'Porcentaje'];
    const totalConsults = kpis.totalConsultations || 1;
    sheet.getRow(6).values = ['Consultas Nuevas', kpis.newConsultations, `${((kpis.newConsultations / totalConsults) * 100).toFixed(1)}%`];
    sheet.getRow(7).values = ['Reconsultas', kpis.reConsultations, `${((kpis.reConsultations / totalConsults) * 100).toFixed(1)}%`];
    applyHeaderStyle(sheet.getRow(5), 'FF0F766E');

    // Tabla de Especialidades
    let rowIndex = 9;
    sheet.getRow(rowIndex).values = ['Especialidad Médica', 'Nuevas', 'Reconsultas', 'Total'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FF0F766E');
    rowIndex++;

    consultationBySpecialty.forEach(item => {
      sheet.getRow(rowIndex).values = [item.specialty, item.newCount, item.reCount, item.newCount + item.reCount];
      rowIndex++;
    });

    // Tabla de Patologías con desglose
    rowIndex += 2;
    sheet.getRow(rowIndex).values = ['Patología / Diagnóstico Detallado', 'Pacientes Nuevos', 'Reconsultas', 'Total Casos'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FF7C3AED');
    rowIndex++;

    secretaryByPathology.slice(0, 50).forEach(item => {
      sheet.getRow(rowIndex).values = [item.name, item.newPatients, item.reconsultations, item.count];
      rowIndex++;
    });

    // Pestaña de DETALLE DE CONSULTAS
    const consultSheet = workbook.addWorksheet('Detalle de Consultas');
    consultSheet.columns = [
      { width: 15 }, { width: 30 }, { width: 15 }, { width: 25 }, { width: 40 }
    ];
    consultSheet.getRow(1).values = ['LISTADO COMPLETO DE CONSULTAS'];
    consultSheet.getRow(3).values = ['Fecha', 'Paciente', 'Tipo', 'Especialidad', 'Diagnóstico'];
    applyHeaderStyle(consultSheet.getRow(3), 'FF0F766E');

    let cIdx = 4;
    consultations.forEach(c => {
      consultSheet.getRow(cIdx).values = [
        new Date(c.date).toLocaleDateString(),
        c.patientName,
        c.consultationType,
        c.doctorSpecialty || '—',
        c.diagnosis || c.reasonForConsultation || '—'
      ];
      cIdx++;
    });

    await downloadWorkbook(workbook, `Reporte_Secretaria_Completo_${startDate}_${endDate}.xlsx`);
  };

  const handleExportMedicines = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Resumen Medicamentos', { views: [{ showGridLines: false }] });
    sheet.columns = [{ width: 35 }, { width: 18 }];

    addWorkbookTitle(sheet, 'INCIDENCIA DE MEDICAMENTOS', `Rango: ${startDate} a ${endDate}`);

    // Si hay un medicamento seleccionado, añadir detalle al inicio
    if (selectedMedicineName && selectedMedicineStats) {
      sheet.getRow(4).values = [`DETALLE ESPECÍFICO: ${selectedMedicineName}`];
      sheet.getRow(4).font = { bold: true, size: 12 };
      sheet.getRow(5).values = ['Indicador', 'Valor'];
      applyHeaderStyle(sheet.getRow(5), 'FF9333EA');
      sheet.getRow(6).values = ['Cantidad Total Unidades', selectedMedicineStats.totalQty];
      sheet.getRow(7).values = ['Número de Recetas', selectedMedicineStats.prescriptionsCount];

      let drIdx = 9;
      sheet.getRow(drIdx).values = ['Top Médicos que lo recetan', 'Cantidad'];
      applyHeaderStyle(sheet.getRow(drIdx), 'FF9333EA');
      drIdx++;
      selectedMedicineStats.topDoctors.forEach(d => {
        sheet.getRow(drIdx).values = [d.name, d.count];
        drIdx++;
      });
      sheet.getRow(drIdx + 1).values = ['—'.repeat(20)];
    }

    // Listas Globales
    const startRow = selectedMedicineName ? sheet.lastRow!.number + 3 : 5;
    let rowIndex = startRow;

    sheet.getRow(rowIndex).values = ['TOP PRODUCTOS INTERNOS (INVENTARIO)', 'Cantidad'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FF9333EA');
    rowIndex++;
    medicineStats.internalMedicines.slice(0, 50).forEach(item => {
      sheet.getRow(rowIndex).values = [item.name, item.count];
      rowIndex++;
    });

    rowIndex += 2;
    sheet.getRow(rowIndex).values = ['TOP PRODUCTOS EXTERNOS', 'Cantidad'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FFEF4444');
    rowIndex++;
    medicineStats.externalMedicines.slice(0, 50).forEach(item => {
      sheet.getRow(rowIndex).values = [item.name, item.count];
      rowIndex++;
    });

    rowIndex += 2;
    sheet.getRow(rowIndex).values = ['DISTRIBUCIÓN POR MOLÉCULA', 'Cantidad'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FF2563EB');
    rowIndex++;
    medicineStats.molecules.slice(0, 30).forEach(item => {
      sheet.getRow(rowIndex).values = [item.name, item.count];
      rowIndex++;
    });

    rowIndex += 2;
    sheet.getRow(rowIndex).values = ['RANKING DE MÉDICOS (PRESCRIPCIÓN)', 'Items Recetados'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FFD97706');
    rowIndex++;
    medicineStats.doctors.slice(0, 30).forEach(item => {
      sheet.getRow(rowIndex).values = [item.name, item.count];
      rowIndex++;
    });

    await downloadWorkbook(workbook, `Reporte_Medicamentos_${startDate}_${endDate}.xlsx`);
  };

  const handleExportTopExternal = async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Top Productos Externos', { views: [{ showGridLines: false }] });
    sheet.columns = [{ width: 8 }, { width: 50 }, { width: 18 }];

    addWorkbookTitle(sheet, 'TOP PRODUCTOS EXTERNOS MÁS RECETADOS', `Rango: ${startDate} a ${endDate}`);

    sheet.getRow(5).values = ['#', 'PRODUCTO', 'INCIDENCIA'];
    applyHeaderStyle(sheet.getRow(5), 'FFE11D48');

    let rowIndex = 6;
    filteredMedicineStats.externalMedicines.slice(0, 50).forEach((item, idx) => {
      sheet.getRow(rowIndex).values = [idx + 1, item.name, `${item.count} veces`];
      rowIndex++;
    });

    await downloadWorkbook(workbook, `Top_Productos_Externos_${startDate}_${endDate}.xlsx`);
  };

  const handleExportDoctor = async () => {
    if (!selectedDoctor) return;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Resumen Médico', { views: [{ showGridLines: false }] });
    sheet.columns = [
      { width: 30 }, // Indicador / Semana
      { width: 18 }, // Valor / Citas
      { width: 18 }  // Horas
    ];

    addWorkbookTitle(sheet, `REPORTE MÉDICO: ${selectedDoctor.name}`, `Rango: ${startDate} a ${endDate}`);

    sheet.getRow(4).values = ['RESUMEN GENERAL'];
    sheet.getRow(4).font = { bold: true, size: 12 };
    sheet.getRow(5).values = ['Indicador', 'Valor', ''];
    applyHeaderStyle(sheet.getRow(5), 'FF0F172A');

    sheet.getRow(6).values = ['Consultas totales', doctorStats.totalConsultations, ''];
    sheet.getRow(7).values = ['Consultas nuevas', doctorStats.newConsultations, ''];
    sheet.getRow(8).values = ['Reconsultas', doctorStats.reConsultations, ''];
    sheet.getRow(9).values = ['Promedio semanal (horas)', doctorStats.avgWeeklyHours.toFixed(1), ''];
    sheet.getRow(10).values = ['Total horas contabilizadas', (doctorStats.weeklyStats.reduce((acc, s) => acc + s.billableMinutes, 0) / 60).toFixed(1), 'h'];

    // Pestaña de DETALLE DE CITAS DIARIAS
    const apptSheet = workbook.addWorksheet('Detalle de Citas');
    apptSheet.columns = [
      { width: 15 }, { width: 15 }, { width: 35 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }
    ];
    apptSheet.getRow(1).values = [`CITAS ATENDIDAS POR ${selectedDoctor.name}`];
    apptSheet.getRow(3).values = ['Semana', 'Fecha/Día', 'Paciente', 'Tipo', 'Real (min)', 'Estimado (min)', 'Contabilizado (min)'];
    applyHeaderStyle(apptSheet.getRow(3), 'FF2563EB');

    let aIdx = 4;
    doctorStats.weeklyStats.forEach(week => {
      week.entries.forEach(entry => {
        const cons = entry.consultation;
        const consDate = new Date(cons.date);
        apptSheet.getRow(aIdx).values = [
          week.week,
          consDate.toLocaleDateString('es-GT', { weekday: 'short', day: '2-digit', month: 'short' }),
          cons.patientName,
          cons.consultationType,
          entry.realMinutes !== null ? entry.realMinutes.toFixed(0) : '—',
          entry.estimatedMinutes,
          entry.billableMinutes.toFixed(0)
        ];
        aIdx++;
      });
    });

    // Pestaña de MEDICAMENTOS DEL DOCTOR
    const medSheet = workbook.addWorksheet('Medicamentos del Doctor');
    medSheet.columns = [{ width: 35 }, { width: 18 }];
    medSheet.getRow(1).values = [`MEDICAMENTOS RECETADOS POR ${selectedDoctor.name}`];

    medSheet.getRow(3).values = ['Medicamentos más recetados', 'Cantidad'];
    applyHeaderStyle(medSheet.getRow(3), 'FF22C55E');
    let mIdx = 4;
    doctorStats.topMeds.forEach(item => {
      medSheet.getRow(mIdx).values = [item.name, item.count];
      mIdx++;
    });

    mIdx += 2;
    medSheet.getRow(mIdx).values = ['Medicamentos menos recetados', 'Cantidad'];
    applyHeaderStyle(medSheet.getRow(mIdx), 'FFEF4444');
    mIdx++;
    doctorStats.leastMeds.forEach(item => {
      medSheet.getRow(mIdx).values = [item.name, item.count];
      mIdx++;
    });

    await downloadWorkbook(workbook, `Reporte_Medico_Detallado_${selectedDoctor.name}.xlsx`);
  };

  const handleExportPrescriptionsDetail = async () => {
    if (prescriptionItems.length === 0) {
      toast.error('No hay recetas en el rango seleccionado');
      return;
    }
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Recetas Detalladas', { views: [{ showGridLines: false }] });
    sheet.columns = [
      { width: 15 }, { width: 35 }, { width: 30 }, { width: 18 }, { width: 40 }, { width: 12 }, { width: 45 }, { width: 15 },
    ];

    addWorkbookTitle(sheet, 'RECETAS DETALLADAS', `Rango: ${startDate} a ${endDate} • ${prescriptionItems.length} items`);

    const headerRow = sheet.addRow(['Fecha', 'Paciente', 'Doctor', 'Especialidad', 'Medicamento', 'Cantidad', 'Dosis', 'Tipo']);
    applyHeaderStyle(headerRow, 'FF1E293B');

    prescriptionItems.forEach(item => {
      const dateStr = item.consultationDate
        ? new Date(item.consultationDate).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })
        : '';
      const row = sheet.addRow([
        dateStr,
        item.patientName || '',
        item.doctorName || '',
        '',
        item.name || '',
        item.quantity || 0,
        item.dosage || '',
        item.isExternal ? 'Externo' : 'Inventario',
      ]);
      row.font = { name: 'Arial', size: 10 };
      row.alignment = { vertical: 'middle' };
      row.border = { bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } } };
    });

    sheet.autoFilter = { from: { row: 8, column: 1 }, to: { row: 8, column: 8 } };
    await downloadWorkbook(workbook, `Recetas_Detalladas_${startDate}_${endDate}.xlsx`);
  };

  const handleExportPharmacy = async () => {
    const selected = pharmacyReports.find(r => r.id === selectedReportId);
    if (!selected) return;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Match Farmacia', { views: [{ showGridLines: false }] });
    sheet.columns = [{ width: 32 }, { width: 32 }, { width: 18 }, { width: 18 }, { width: 18 }];

    addWorkbookTitle(sheet, 'MATCH FARMACIA VS RECETAS', `Rango: ${pharmacyDateStart} a ${pharmacyDateEnd}`);
    sheet.getRow(5).values = ['Indicador', 'Valor'];
    applyHeaderStyle(sheet.getRow(5), 'FF0F766E');
    sheet.getRow(6).values = ['Ventas FAR (items vendidos)', pharmacyMatch.totalSalesItems];
    sheet.getRow(7).values = ['Recetas FAR (items internos recetados)', pharmacyMatch.internalPrescriptionItems];
    sheet.getRow(8).values = ['% Items Vendidos (vendidos/recetados)', `${(pharmacyMatch.matchRate * 100).toFixed(1)}%`];
    sheet.getRow(9).values = ['Consultas c/ Receta FAR', pharmacyMatch.totalConsultationsWithPrescription];
    sheet.getRow(10).values = ['Consultas Completas (100% surtidas)', `${pharmacyMatch.completePrescriptionsCount} de ${pharmacyMatch.totalConsultationsWithPrescription} (${(pharmacyMatch.completePrescriptionsRate * 100).toFixed(1)}%)`];
    sheet.getRow(11).values = ['Recetas c/ Meds Internos (consultas)', pharmacyMatch.prescriptionsWithInternalMeds];

    // Detail table: prescriptions by patient with completeness status (only internal items)
    let rowIndex = 13;
    sheet.getRow(rowIndex).values = ['PACIENTE', 'MEDICAMENTO', 'Vendidos', 'Recetados', 'Estado'];
    applyHeaderStyle(sheet.getRow(rowIndex), 'FF2563EB');
    rowIndex++;

    // Group matched items by patient+doctor+date to determine completeness (only internal)
    const consultationsByPatientDate = new Map<string, { items: typeof pharmacyMatch.matched; complete: boolean }>();
    pharmacyMatch.matched.forEach(m => {
      const dateKey = m.dateMs || 0;
      const cKey = `${normalizeText(m.patientName)}|${normalizeText(m.doctorName || '')}|${dateKey}`;
      if (!consultationsByPatientDate.has(cKey)) {
        consultationsByPatientDate.set(cKey, { items: [], complete: false });
      }
      consultationsByPatientDate.get(cKey)!.items.push(m);
    });
    consultationsByPatientDate.forEach(entry => {
      const allFullySold = entry.items.every(m => m.soldQuantity >= m.prescribedQuantity);
      entry.complete = allFullySold;
    });

    pharmacyMatch.matched.forEach(m => {
      const dateKey = m.dateMs || 0;
      const cKey = `${normalizeText(m.patientName)}|${normalizeText(m.doctorName || '')}|${dateKey}`;
      const c = consultationsByPatientDate.get(cKey);
      const status = c?.complete ? 'COMPLETA' : 'INCOMPLETA';
      sheet.getRow(rowIndex).values = [m.patientName, m.productName, m.soldQuantity, m.prescribedQuantity, status];
      const row = sheet.getRow(rowIndex);
      row.getCell(5).font = { bold: true, color: { argb: c?.complete ? 'FF059669' : 'FFDC2626' } };
      rowIndex++;
    });

    // Revisar — external sales detected
    if (pharmacyMatch.externalSalesDetected.length > 0) {
      rowIndex += 2;
      sheet.getRow(rowIndex).values = ['FECHA', 'PACIENTE', 'PRODUCTO', 'CÓDIGO', 'CANT.', 'MOTIVO'];
      applyHeaderStyle(sheet.getRow(rowIndex), 'FFD97706');
      rowIndex++;
      pharmacyMatch.externalSalesDetected.forEach(flag => {
        sheet.getRow(rowIndex).values = [
          flag.dateMs ? formatDate(flag.dateMs) : '—',
          flag.patientName,
          flag.productName,
          flag.productCode,
          flag.soldQuantity,
          flag.reason === 'not-in-catalog' ? 'NO EN CATÁLOGO' : 'MARCADO EXTERNO',
        ];
        rowIndex++;
      });
    }

    // Unsold items (fuga)
    if (pharmacyMatch.prescribedOnly.length > 0) {
      rowIndex += 2;
      sheet.getRow(rowIndex).values = ['PACIENTE', 'MEDICAMENTO', 'Recetados', 'Doctor', 'Estado'];
      applyHeaderStyle(sheet.getRow(rowIndex), 'FFDC2626');
      rowIndex++;
      pharmacyMatch.prescribedOnly.forEach(item => {
        sheet.getRow(rowIndex).values = [item.patientName, item.productName, item.prescribedQuantity, item.doctorName || '', 'SIN VENTA'];
        sheet.getRow(rowIndex).getCell(5).font = { bold: true, color: { argb: 'FFDC2626' } };
        rowIndex++;
      });
    }

    // Sold without prescription
    if (pharmacyMatch.soldOnly.length > 0) {
      rowIndex += 2;
      sheet.getRow(rowIndex).values = ['PACIENTE', 'MEDICAMENTO', 'Vendidos', 'Vendedor', 'Estado'];
      applyHeaderStyle(sheet.getRow(rowIndex), 'FF059669');
      rowIndex++;
      pharmacyMatch.soldOnly.forEach(item => {
        sheet.getRow(rowIndex).values = [item.patientName, item.productName, item.soldQuantity, item.sellerName || '', 'SIN RECETA'];
        sheet.getRow(rowIndex).getCell(5).font = { bold: true, color: { argb: 'FF059669' } };
        rowIndex++;
      });
    }

    await downloadWorkbook(workbook, `Match_Farmacia_Completo_${selected.fileName}.xlsx`);
  };

  const handleSpecialExamOrderExport = async (rows: SpecialExamOrderRow[]) => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Resonancias y EEG', { views: [{ showGridLines: false }] });
    addWorkbookTitle(sheet, 'RESONANCIAS Y EEG INDICADOS', `Rango: ${startDate} a ${endDate} · ${rows.length} órdenes`);
    sheet.getRow(5).values = ['Fecha', 'Estudio', 'Tipo', 'Paciente', 'Médico que indicó', 'Estado', 'ID de consulta'];
    applyHeaderStyle(sheet.getRow(5), 'FF4338CA');
    const categories = { resonance: 'Resonancia', 'super-eeg': 'Super EEG', eeg: 'Otros EEG' };
    const statuses = { in_progress: 'En curso', finished: 'Finalizada', delivered: 'Entregada' };
    rows.forEach((row, index) => {
      sheet.getRow(index + 6).values = [
        formatDate(row.date), row.examName, categories[row.category], row.patientName,
        row.doctorName, statuses[row.status], row.consultationId,
      ];
    });
    [18, 36, 20, 34, 32, 18, 28].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
    sheet.autoFilter = { from: 'A5', to: `G${Math.max(6, rows.length + 5)}` };
    await downloadWorkbook(workbook, `Resonancias_EEG_Indicados_${startDate}_${endDate}.xlsx`);
  };

  const handleMegaExport = async () => {
    setMegaExporting(true);
    try {
      const exportData: MegaExportData = {
        startDate,
        endDate,
        totalConsultations: kpis.totalConsultations,
        newConsultations: kpis.newConsultations,
        reConsultations: kpis.reConsultations,
        unfinishedCount: unfinishedConsultationsList.length,
        totalAppointments: kpis.totalAppointments,
        totalArrived: kpis.totalArrived,
        weeklyFillRate,
        pharmacyFillRate,
        totalPatients: patients.length,
        criticalPatients: patients.filter(p => getMissingFields(p).length >= 5).length,
        alertPatients: patients.filter(p => { const m = getMissingFields(p).length; return m >= 3 && m < 5; }).length,
        okPatients: patients.filter(p => getMissingFields(p).length < 3).length,
        capacityContracted: doctorSchedules.reduce((acc, s) => acc + (s.maxPatients || 0), 0),
        capacityAttended: arrivedAppointments.length,
        totalInternalItems: filteredMedicineStats.internalItems,
        totalExternalItems: filteredMedicineStats.externalItems,
        totalItems: filteredMedicineStats.totalItems,
        internalMedicines: filteredMedicineStats.internalMedicines.slice(0, 50),
        externalMedicines: filteredMedicineStats.externalMedicines.slice(0, 50),
        molecules: filteredMedicineStats.molecules.slice(0, 8),
        topDoctors: filteredMedicineStats.doctors.slice(0, 8),
        consultations,
      };
      await generateMegaExcel(exportData);
      toast.success('Mega resumen exportado correctamente');
      setShowMegaExportModal(false);
    } catch (e) {
      console.error('Error exporting mega report:', e);
      toast.error('Error al exportar el mega resumen');
    } finally {
      setMegaExporting(false);
    }
  };

  const setPreset = (preset: 'week' | 'month' | 'year' | 'iso') => {
    const today = new Date();
    if (preset === 'week') {
      const start = new Date(today);
      start.setDate(today.getDate() - 6);
      setStartDate(start.toLocaleDateString('en-CA'));
      setEndDate(today.toLocaleDateString('en-CA'));
      return;
    }
    if (preset === 'month') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      setStartDate(start.toLocaleDateString('en-CA'));
      setEndDate(end.toLocaleDateString('en-CA'));
      return;
    }
    if (preset === 'year') {
      const start = new Date(today.getFullYear(), 0, 1);
      const end = new Date(today.getFullYear(), 11, 31);
      setStartDate(start.toLocaleDateString('en-CA'));
      setEndDate(end.toLocaleDateString('en-CA'));
      return;
    }
    const isoStart = getIsoWeekStart(today);
    const isoEnd = new Date(isoStart);
    isoEnd.setDate(isoStart.getDate() + 6);
    setStartDate(isoStart.toLocaleDateString('en-CA'));
    setEndDate(isoEnd.toLocaleDateString('en-CA'));
  };

  const contribucionMeta = (goal: number | null, actual: number) => {
    if (goal === null || goal <= 0) {
      return <p className="mt-1 text-[11px] font-semibold text-brand-200">Sin meta configurada</p>;
    }
    const pct = goal > 0 ? (actual / goal) * 100 : null;
    const tone = goalTone(actual, goal);
    const toneClass = tone === 'good'
      ? 'text-emerald-200'
      : tone === 'warning'
        ? 'text-amber-200'
        : tone === 'bad'
          ? 'text-rose-200'
          : 'text-brand-200';
    return (
      <p className="mt-1 text-[11px] font-semibold text-brand-100">
        {reportOriginFilter === 'all' ? 'Meta' : 'Meta global'} {formatNumber(goal)} · Cumplimiento{' '}
        <span className={`font-bold ${toneClass}`}>{pct === null ? '—' : `${pct.toFixed(1)}%`}</span>
      </p>
    );
  };

  const tabList = [
    { id: 'overview', label: 'Resumen', icon: BarChart3 },
    { id: 'clinics', label: 'Clínicas', icon: Building2 },
    { id: 'secretary', label: 'Citas', icon: Calendar },
    { id: 'quality', label: 'Calidad', icon: ShieldCheck },
    { id: 'medicines', label: 'Medicamentos', icon: Pill },
    { id: 'doctors', label: 'Médicos', icon: Stethoscope },
    { id: 'pharmacy', label: 'Farmacia', icon: FileSpreadsheet }
  ] as const;

  return (
    <div className="space-y-6 pb-12 relative">
      <AnimatePresence>
        {loading && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <MedicalSpinner message="Cargando datos..." size="lg" />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col md:flex-row gap-4 md:items-center md:justify-between">
        <div>
          <h2 className="text-3xl font-bold text-slate-800 flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-brand-600" /> Dashboard de Reportes
          </h2>
          <p className="text-base text-slate-500 mt-1">Analítica integral y exportación de reportes en Excel</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => setPreset('iso')} className="px-3 py-2 text-base font-bold rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200">Semana ISO</button>
          <button onClick={() => setPreset('week')} className="px-3 py-2 text-base font-bold rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200">Últimos 7 días</button>
          <button onClick={() => setPreset('month')} className="px-3 py-2 text-base font-bold rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200">Mes</button>
          <button onClick={() => setPreset('year')} className="px-3 py-2 text-base font-bold rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200">Año</button>

          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="text-base font-bold text-slate-600 bg-transparent outline-none" />
            <span className="text-slate-400 text-base">a</span>
            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="text-base font-bold text-slate-600 bg-transparent outline-none" />
          </div>
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2">
            <Users className="w-4 h-4 text-slate-400" />
            <select
              aria-label="Filtrar reportes por origen del paciente"
              value={reportOriginFilter}
              onChange={e => setReportOriginFilter(e.target.value)}
              className="max-w-[220px] bg-transparent text-base font-bold text-slate-600 outline-none"
            >
              <option value="all">Todos los orígenes</option>
              {originOptions.map(option => (
                <option key={option.value} value={option.value}>{option.value} ({option.count})</option>
              ))}
            </select>
            {reportOriginFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setReportOriginFilter('all')}
                aria-label="Limpiar filtro de origen"
                className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button onClick={refreshData} className="p-2 bg-brand-600 text-white rounded-xl hover:bg-brand-700 shadow">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={() => setShowMegaExportModal(true)} className="px-4 py-2 text-sm font-bold rounded-xl bg-slate-900 text-white flex items-center gap-2 hover:bg-slate-800 shadow">
            <Download className="w-4 h-4" /> Mega Resumen
          </button>
        </div>
      </div>

      <div className="flex bg-white p-2 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto scrollbar-hide snap-x">
        <div className="flex gap-2 min-w-max">
          {tabList.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-2 rounded-xl text-base font-bold transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div aria-label="Significado de los colores de los indicadores" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700">
        <span className="font-bold text-slate-800">Indicadores:</span>
        {(['good', 'warning', 'bad', 'neutral'] as const).map(tone => (
          <span key={tone} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-full ${REPORT_TONE_STYLES[tone].dot}`} aria-hidden="true" />
            {REPORT_TONE_STYLES[tone].text}
          </span>
        ))}
        <span className="text-slate-500">Cada indicador usa la meta o regla indicada en su tarjeta.</span>
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* NOTA EXPLICATIVA PARA ADMINISTRADORES */}
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex gap-3 items-start">
            <div className="w-5 h-5 mt-0.5 shrink-0 rounded-full bg-blue-500 flex items-center justify-center text-white text-sm font-bold">i</div>
            <div className="text-base text-blue-800 leading-relaxed">
              <p className="font-bold mb-1">¿Cómo leer estos números?</p>
              <p>
                <span className="font-semibold">Total Consultas</span> = suma de pacientes <span className="font-semibold">Nuevos + Reconsultas</span> con expediente cerrado.<br />
                <span className="font-semibold">Citas Llegadas</span> = número físico de pacientes que pasaron a clínica (check-in / pagado).
              </p>
            </div>
          </div>

          {/* KPI CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {/* 1. Total Consultas — CARD PRINCIPAL */}
            <motion.div 
              className="bg-gradient-to-br from-brand-600 to-brand-700 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden hover:shadow-2xl transition-all"
            >
              <div 
                className="cursor-pointer group flex justify-between items-start"
                onClick={() => setShowSpecialtyModal('total')}
              >
                <div>
                  <p className="text-base uppercase tracking-widest text-brand-100 font-bold">Total Consultas</p>
                  <h3 className="text-4xl font-bold mt-2 group-hover:scale-105 transition-transform origin-left">{formatNumber(kpis.totalConsultations)}</h3>
                </div>
                <div className="bg-white/10 p-2 rounded-xl group-hover:bg-white/20 transition-colors">
                  <Activity className="w-5 h-5 text-white" />
                </div>
              </div>
              
              <div className="mt-5 space-y-2 border-t border-white/20 pt-4">
                <div 
                  className="cursor-pointer group/new bg-white/5 hover:bg-white/10 px-3 py-2.5 rounded-xl transition-colors"
                  onClick={() => setShowSpecialtyModal('new')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-sm leading-tight text-brand-200 uppercase tracking-wide font-bold">Nuevas</p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <p className="text-xl font-bold text-white">{formatNumber(kpis.newConsultations)}</p>
                      <ChevronRight className="w-4 h-4 text-brand-300 group-hover/new:text-white group-hover/new:translate-x-1 transition-all" />
                    </div>
                  </div>
                  {contribucionMeta(primeraGoalPeriod, kpis.newConsultations)}
                </div>
                
                <div 
                  className="cursor-pointer group/re bg-white/5 hover:bg-white/10 px-3 py-2.5 rounded-xl transition-colors"
                  onClick={() => setShowSpecialtyModal('re')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-sm leading-tight text-brand-200 uppercase tracking-wide font-bold">Reconsultas</p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <p className="text-xl font-bold text-white">{formatNumber(kpis.reConsultations)}</p>
                      <ChevronRight className="w-4 h-4 text-brand-300 group-hover/re:text-white group-hover/re:translate-x-1 transition-all" />
                    </div>
                  </div>
                  {contribucionMeta(reconsultaGoalPeriod, kpis.reConsultations)}
                </div>

                <button
                  type="button"
                  onClick={() => setShowUnfinishedConsultationsModal(true)}
                  className="mt-1 w-full rounded-xl bg-amber-300/15 px-3 py-2.5 text-left transition-colors hover:bg-amber-300/25 focus:outline-none focus:ring-2 focus:ring-amber-200"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-sm leading-tight font-bold uppercase tracking-wide text-amber-100">Consultas no finalizadas</p>
                    <span className="shrink-0 rounded-full bg-amber-300/30 px-2.5 py-0.5 text-sm font-bold text-white">
                      {formatNumber(unfinishedConsultationsList.length)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-amber-100">
                    {formatNumber(unfinishedByDoctor.length)} {unfinishedByDoctor.length === 1 ? 'médico' : 'médicos'} con pendientes
                    {' · '}
                    {formatNumber(unfinishedConsultationsList.filter(c => c.consultationType === 'Nueva').length)} nuevas
                    {' · '}
                    {formatNumber(unfinishedConsultationsList.filter(c => c.consultationType === 'Reconsulta').length)} reconsultas
                  </p>
                </button>
              </div>

              <div className="mt-4 flex items-center text-sm text-brand-100 font-bold gap-1">
                <span className="text-white opacity-80">Haz clic en total, nuevas o reconsultas para ver el desglose</span>
              </div>
            </motion.div>

            {/* 3. Doctors Not Prescribing */}
            <motion.div 
              className="bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden hover:shadow-2xl transition-all"
            >
              <div 
                className="cursor-pointer group flex justify-between items-start"
                onClick={() => setShowDoctorsNotPrescribingModal(true)}
              >
                <div>
                  <p className="text-base uppercase tracking-widest text-indigo-100 font-bold">Sin Receta</p>
                  <h3 className="text-4xl font-bold mt-2 group-hover:scale-105 transition-transform origin-left">{formatNumber(doctorsNotPrescribingList.length)}</h3>
                </div>
                <div className="bg-white/10 p-2 rounded-xl group-hover:bg-white/20 transition-colors">
                  <Stethoscope className="w-5 h-5 text-white" />
                </div>
              </div>
              <div className="mt-4 flex items-center text-sm text-indigo-100 font-bold gap-1 pt-4 border-t border-white/20">
                <span className="text-white opacity-80">Haz clic para ver los motivos de no prescripción</span>
              </div>
            </motion.div>

            {/* 4. Recetas y surtibilidad de todas las especialidades */}
            <div className={`rounded-3xl border p-6 shadow-sm ${allPrescriptionClasses.bg}`}>
              <p className={`text-sm font-bold uppercase tracking-wide ${allPrescriptionClasses.label}`}>Consultas con receta</p>
              <p className={`mt-2 text-4xl font-bold ${allPrescriptionClasses.value}`}>{specialtyReports.all.prescriptionRate.toFixed(1)}%</p>
              <p className="mt-1 text-sm text-slate-700">{specialtyReports.all.withPrescription} de {specialtyReports.all.total} consultas finalizadas</p>
              <div className="mt-5 border-t border-slate-200 pt-4">
                <p className={`text-sm font-semibold ${allFillClasses.label}`}>Recetas surtibles al 100%</p>
                {inventoryLoadStatus === 'loaded' ? (
                  <p className={`mt-1 text-xl font-bold ${allFillClasses.value}`}>
                    {specialtyReports.all.fillablePrescriptions} de {specialtyReports.all.withPrescription}
                    <span className="ml-2 text-base font-semibold">({specialtyReports.all.fillableRate.toFixed(1)}%)</span>
                  </p>
                ) : <p className="mt-1 text-sm text-amber-800">{inventoryLoadStatus === 'loading' ? 'Cargando inventario…' : 'No se pudo cargar el inventario'}</p>}
                <p className="mt-2 text-xs text-slate-600">Según existencias actuales de Farmacia; sin meta de surtibilidad configurada.</p>
              </div>
            </div>
          </div>

          <section className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-800">Resumen de {selectedSpecialtyLabel.toLowerCase()}</h3>
                <p className="text-sm text-slate-500">{overviewSpecialtyView === 'target' ? 'Epilepsia, Parkinson, dolor y tumores' : 'Especialidades no objetivo (Neurología general)'} en el periodo seleccionado.</p>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                Grupo de especialidades
                <select
                  aria-label="Seleccionar grupo de especialidades del resumen"
                  value={overviewSpecialtyView}
                  onChange={e => setOverviewSpecialtyView(e.target.value as 'target' | 'general')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="target">Especialidades objetivo</option>
                  <option value="general">Neurología general</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {overviewSpecialtyView === 'target' ? (
                <button type="button" onClick={() => setShowTargetSpecialtiesModal(true)} aria-label="Ver detalle de consultas objetivo por especialidad" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left cursor-pointer hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Consultas objetivo</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-900">{formatNumber(selectedSpecialtySummary.total)}</p>
                  {targetGoalTotals.total > 0 ? (
                    <p className="mt-1 text-xs font-semibold text-emerald-800">
                      {reportOriginFilter === 'all' ? 'Meta' : 'Meta global'} {formatNumber(targetGoalTotals.total)} · Cumplimiento{' '}
                      <span className={goalTone(selectedSpecialtySummary.total, targetGoalTotals.total) === 'good' ? 'text-emerald-700' : goalTone(selectedSpecialtySummary.total, targetGoalTotals.total) === 'warning' ? 'text-amber-700' : 'text-rose-700'}>
                        {((selectedSpecialtySummary.total / targetGoalTotals.total) * 100).toFixed(1)}%
                      </span>
                    </p>
                  ) : (
                    <p className="mt-1 text-xs font-semibold text-emerald-800">Sin meta configurada</p>
                  )}
                  <p className="mt-2 text-xs font-semibold text-emerald-800">Ver detalle por especialidad →</p>
                </button>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">{overviewSpecialtyView === ('target' as string) ? 'Consultas objetivo' : 'Consultas generales'}</p>
                <p className="mt-1 text-2xl font-bold text-emerald-900">{formatNumber(selectedSpecialtySummary.total)}</p>
                </div>
              )}
              <div className={`rounded-xl border p-4 ${selectedPrescriptionClasses.bg}`}>
                <p className={`text-xs font-bold uppercase tracking-wide ${selectedPrescriptionClasses.label}`}>Con receta</p>
                <p className={`mt-1 text-2xl font-bold ${selectedPrescriptionClasses.value}`}>{selectedSpecialtySummary.prescriptionRate.toFixed(1)}%</p>
                <p className="text-xs text-slate-600">{selectedSpecialtySummary.withPrescription} de {selectedSpecialtySummary.total}</p>
                <p className="text-xs text-slate-600">🟢 ≥80% · 🟡 50-79% · 🔴 &lt;50%</p>
              </div>
              <div className={`rounded-xl border p-4 ${selectedFillClasses.bg}`}>
                <p className={`text-xs font-bold uppercase tracking-wide ${selectedFillClasses.label}`}>Recetas surtibles</p>
                {inventoryLoadStatus === 'loaded' ? <>
                  <p className={`mt-1 text-2xl font-bold ${selectedFillClasses.value}`}>{selectedSpecialtySummary.fillableRate.toFixed(1)}%</p>
                  <p className="text-xs text-slate-600">{selectedSpecialtySummary.fillablePrescriptions} de {selectedSpecialtySummary.withPrescription} surtibles al 100%</p>
                </> : <p className="mt-1 text-sm text-amber-800">{inventoryLoadStatus === 'loading' ? 'Cargando inventario…' : 'Inventario no disponible'}</p>}
                {overviewSpecialtyView === 'target' && (
                  <button
                    type="button"
                    onClick={() => setShowTargetFillRateModal(true)}
                    aria-label="Ver porcentaje de recetas completas por especialidad objetivo"
                    className="group mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left shadow-sm transition-all hover:border-slate-300 hover:shadow"
                  >
                    <span className="min-w-0">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">Detalle</span>
                      <span className="block text-xs font-bold text-slate-800">Recetas completas</span>
                      <span className="block text-[11px] font-semibold text-slate-500">por especialidad objetivo</span>
                    </span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors group-hover:bg-slate-900 group-hover:text-white">
                      <ChevronRight className="h-4 w-4" />
                    </span>
                  </button>
                )}
              </div>
              {(() => {
                const examTone = reportToneClasses(rateTone(selectedSpecialtySummary.examRate, 80, 50));
                return (
                  <div className={`rounded-xl border p-4 ${examTone.bg}`}>
                    <p className={`text-xs font-bold uppercase tracking-wide ${examTone.label}`}>Con exámenes diagnósticos</p>
                    <p className={`mt-1 text-2xl font-bold ${examTone.value}`}>{selectedSpecialtySummary.examRate.toFixed(1)}%</p>
                    <p className="text-xs text-slate-600">{selectedSpecialtySummary.withExams} de {selectedSpecialtySummary.total}</p>
                    <p className="text-xs text-slate-600">🟢 ≥80% · 🟡 50-79% · 🔴 &lt;50%</p>
                  </div>
                );
              })()}
              {(() => {
                const refTone = reportToneClasses(rateTone(selectedSpecialtySummary.referralRate, 80, 50));
                return (
                  <button
                    type="button"
                    onClick={() => setShowTargetReferralsModal(true)}
                    className={`rounded-xl border p-4 text-left hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-slate-400 ${refTone.bg}`}
                  >
                    <p className={`text-xs font-bold uppercase tracking-wide ${refTone.label}`}>Referencias a especialidades</p>
                    <p className={`mt-1 text-2xl font-bold ${refTone.value}`}>{selectedSpecialtySummary.referralRate.toFixed(1)}%</p>
                    <span className="text-xs font-semibold text-slate-600">{selectedSpecialtySummary.withReferrals} de {selectedSpecialtySummary.total} · Ver detalle →</span>
                    <p className="text-xs text-slate-600">🟢 ≥80% · 🟡 50-79% · 🔴 &lt;50%</p>
                  </button>
                );
              })()}
            </div>
          </section>

          <section className="bg-white rounded-3xl border border-amber-200 shadow-sm overflow-hidden" aria-label="Medicamentos faltantes para completar recetas">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-amber-200 bg-amber-50 p-5">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  Medicamentos que faltaron para completar recetas
                </h3>
                <p className="mt-1 text-sm text-amber-700">
                  Items recetados sin stock suficiente o marcados como externos, según el grupo seleccionado.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-xl border border-amber-200 bg-white p-1" role="group" aria-label="Grupo de especialidades para medicamentos faltantes">
                  <button
                    type="button"
                    onClick={() => setOverviewSpecialtyView('target')}
                    aria-pressed={overviewSpecialtyView === 'target'}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${overviewSpecialtyView === 'target' ? 'bg-amber-600 text-white' : 'text-amber-800 hover:bg-amber-50'}`}
                  >
                    Objetivo
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewSpecialtyView('general')}
                    aria-pressed={overviewSpecialtyView === 'general'}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${overviewSpecialtyView === 'general' ? 'bg-amber-600 text-white' : 'text-amber-800 hover:bg-amber-50'}`}
                  >
                    Neurología general
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMissingMedicines(value => !value)}
                  aria-expanded={showMissingMedicines}
                  aria-controls="overview-missing-medicines-panel"
                  aria-label={showMissingMedicines ? 'Ocultar medicamentos faltantes' : 'Mostrar medicamentos faltantes'}
                  className="rounded-lg border border-amber-200 bg-white p-2 text-amber-700 hover:bg-amber-100"
                >
                  <ChevronDown className={`h-5 w-5 transition-transform ${showMissingMedicines ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 px-5 py-3 text-sm">
              <span className="font-semibold text-slate-600">Mostrando: {selectedSpecialtyLabel}</span>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                {overviewFillRate.missingMedicines.length} {overviewFillRate.missingMedicines.length === 1 ? 'medicamento' : 'medicamentos'}
              </span>
            </div>
            {showMissingMedicines && (
              <div id="overview-missing-medicines-panel">
                {inventoryLoadStatus !== 'loaded' ? (
                  <div className="p-8 text-center text-sm font-semibold text-amber-800">
                    {inventoryLoadStatus === 'loading' ? 'Cargando inventario para calcular faltantes…' : 'No se pudo cargar el inventario.'}
                  </div>
                ) : overviewFillRate.missingMedicines.length === 0 ? (
                  <div className="p-8 text-center">
                    <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                    <p className="text-emerald-600 font-bold text-lg">Todos los medicamentos recetados tienen stock suficiente</p>
                    <p className="text-sm text-slate-500 mt-1">No hay faltantes para {selectedSpecialtyLabel.toLowerCase()} en el período seleccionado.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-amber-50">
                        <tr className="text-left text-amber-800 text-xs uppercase tracking-widest">
                          <th className="p-3 font-bold">Medicamento</th>
                          <th className="p-3 font-bold text-center">Veces recetado</th>
                          {showOverviewMissingStockColumn && <th className="p-3 font-bold text-center">Stock actual</th>}
                          <th className="p-3 font-bold text-center">Motivo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {overviewFillRate.missingMedicines.map((med, idx) => (
                          <tr key={`${med.name}-${idx}`} className="hover:bg-amber-50/50">
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                {med.isExternal && <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-[10px] font-bold rounded-full uppercase">Externo</span>}
                                <span className="font-semibold text-slate-800">{med.name}</span>
                              </div>
                            </td>
                            <td className="p-3 text-center font-bold text-slate-700">{med.timesPrescribed}</td>
                            {showOverviewMissingStockColumn && (
                              <td className="p-3 text-center">
                                {!med.isExternal && (
                                  <span className={`font-bold ${med.currentStock <= 0 ? 'text-red-600' : 'text-amber-600'}`}>
                                    {med.currentStock}
                                  </span>
                                )}
                              </td>
                            )}
                            <td className="p-3 text-center">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                                med.reason === 'externo' ? 'bg-amber-100 text-amber-800' :
                                med.reason === 'sin_stock' ? 'bg-red-100 text-red-800' :
                                'bg-orange-100 text-orange-800'
                              }`}>
                                {med.reason === 'externo' ? 'Externo — comprar fuera' :
                                 med.reason === 'sin_stock' ? 'Sin stock' : 'Stock insuficiente'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          <SpecialExamOrdersSummary
            rows={reportDataError ? [] : specialExamOrderRows}
            periodLabel={periodLabel}
            loading={loading}
            error={reportDataError}
            onExport={handleSpecialExamOrderExport}
          />

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3" aria-label="Indicadores de calidad del periodo">
            <div className={`rounded-2xl border p-4 ${getRateClasses(qualityData.total ? qualityControlMetrics.dataQualityRate : null).bg}`}>
              <p className={`text-sm font-bold ${getRateClasses(qualityData.total ? qualityControlMetrics.dataQualityRate : null).label}`}>Calidad de datos registrados</p>
              <p className={`text-2xl font-bold ${getRateClasses(qualityData.total ? qualityControlMetrics.dataQualityRate : null).value}`}>{qualityData.total ? `${qualityControlMetrics.dataQualityRate.toFixed(0)}%` : '—'}</p>
              <p className="text-xs text-slate-600">{qualityData.ok} de {qualityData.total} completos</p>
              <p className="text-xs text-slate-600">Bien ≥95%, atención 90–94%, crítico &lt;90%</p>
            </div>
            <div className={`rounded-2xl border p-4 ${getRateClasses(qualityControlMetrics.totalDuplicateClusters ? qualityControlMetrics.duplicateResolutionRate : null).bg}`}>
              <p className={`text-sm font-bold ${getRateClasses(qualityControlMetrics.totalDuplicateClusters ? qualityControlMetrics.duplicateResolutionRate : null).label}`}>Medicamentos resueltos</p>
              <p className={`text-2xl font-bold ${getRateClasses(qualityControlMetrics.totalDuplicateClusters ? qualityControlMetrics.duplicateResolutionRate : null).value}`}>{qualityControlMetrics.totalDuplicateClusters ? `${qualityControlMetrics.duplicateResolutionRate.toFixed(0)}%` : '—'}</p>
              <p className="text-xs text-slate-600">{qualityControlMetrics.resolvedClusters} de {qualityControlMetrics.totalDuplicateClusters}</p>
              <p className="text-xs text-slate-600">Bien ≥95%, atención 90–94%, crítico &lt;90%</p>
            </div>
          </section>

          <section className="bg-white rounded-3xl border border-indigo-200 shadow-sm p-5 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-800">Avance contra metas de consulta</h3>
              <p className="text-sm text-slate-500">Comparación de consultas reales contra las metas configuradas por especialidad.</p>
              {reportOriginFilter !== 'all' && (
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  El filtro de origen aplica al real; la meta se mantiene global porque no está dividida por origen.
                </p>
              )}
            </div>
            {!consultationGoals ? (
              <p className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm font-semibold text-amber-800">No hay metas de consulta configuradas para {reportYear}. Configurelas en Panel Administrativo → Metas del Mes.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {([
                  { title: 'Primera Consulta', real: kpis.newConsultations, goal: primeraGoalPeriod ?? 0 },
                  { title: 'Reconsulta', real: kpis.reConsultations, goal: reconsultaGoalPeriod ?? 0 },
                ]).map(item => {
                  const pct = item.goal > 0 ? (item.real / item.goal) * 100 : null;
                  return (
                    <div key={item.title} className={`rounded-xl border-2 p-4 text-left ${reportToneClasses(goalTone(item.real, item.goal)).bg}`}>
                      <p className="text-sm font-bold text-slate-700">{item.title}</p>
                      <p className="mt-2 text-2xl font-bold text-slate-900">{formatNumber(item.real)} <span className="text-sm font-medium text-slate-500">de {formatNumber(item.goal)}</span></p>
                      <p className={`text-sm ${reportToneClasses(goalTone(item.real, item.goal)).value}`}>Cumplimiento: {pct === null ? '—' : `${pct.toFixed(1)}%`}</p>
                      <p className="mt-1 text-xs text-slate-600">🟢 ≥100% · 🟡 80-99% · 🔴 &lt;80%</p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* TABLA DE DIAGNÓSTICOS AGRUPADOS */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b flex flex-col md:flex-row md:items-center justify-between bg-slate-50/60 gap-4">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Resumen General por Tipo de Consulta</h3>
                <p className="text-sm text-slate-400 mt-0.5">Distribución de prescripciones y exámenes según el factor de agrupación</p>
              </div>
              <div className="flex items-center space-x-3">
                <span className="text-sm text-slate-500 font-medium">Agrupar por:</span>
                <select
                  value={diagnosisGroupBy}
                  onChange={(e) => setDiagnosisGroupBy(e.target.value as any)}
                  className="bg-white border border-slate-200 text-base rounded-xl px-3 py-1.5 focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-medium text-slate-700 shadow-sm transition-all"
                >
                  <option value="specialty">Especialidad</option>
                  <option value="doctor">Profesional (Doctor)</option>
                </select>
                <span className="text-base font-bold text-brand-600 border-l border-slate-200 pl-3">{diagnosisTable.totals.count} consultas</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-base">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest" rowSpan={2}>Tipo de Consulta</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-center" rowSpan={2}>Nº Pacientes</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-center border-l border-slate-200" colSpan={3}>% de Receta</th>
                    {diagnosisGroupBy === 'doctor' && (
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-center border-l border-slate-200" colSpan={2}>Medicamentos</th>
                    )}
                  </tr>
                  <tr className="bg-slate-50 border-t border-slate-200">
                    <th className="p-3 text-sm text-slate-500 uppercase font-bold tracking-widest text-center border-l border-slate-200">Con Receta Farma.</th>
                    <th className="p-3 text-sm text-slate-500 uppercase font-bold tracking-widest text-center">Exámenes Dx</th>
                    <th className="p-3 text-sm text-slate-500 uppercase font-bold tracking-widest text-center">Ref. Interna</th>
                    {diagnosisGroupBy === 'doctor' && (
                      <>
                        <th className="p-3 text-sm text-slate-500 uppercase font-bold tracking-widest text-center border-l border-slate-200">Total Medicamentos Recetados</th>
                        <th className="p-3 text-sm text-slate-500 uppercase font-bold tracking-widest text-center">% Meds Internos</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {diagnosisTable.rows.map(row => (
                    <tr key={row.label} className={`hover:bg-slate-50 transition-colors ${row.count === 0 ? 'opacity-40' : ''}`}>
                      <td className="p-4 font-semibold text-slate-700">{row.label}</td>
                      <td className="p-4 text-center font-bold text-slate-800">{row.count}</td>
                      <td className="p-4 text-center border-l border-slate-100">
                        {row.count > 0 ? (
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${row.pctPharmacy > 0 ? 'bg-emerald-50 text-emerald-700' : 'text-slate-400'}`}>
                            {row.pctPharmacy}%
                          </span>
                        ) : '—'}
                      </td>
                      <td className="p-4 text-center">
                        {row.count > 0 ? (
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${row.pctExams > 0 ? 'bg-blue-50 text-blue-700' : 'text-slate-400'}`}>
                            {row.pctExams}%
                          </span>
                        ) : '—'}
                      </td>
                      <td className="p-4 text-center">
                        {row.count > 0 ? (
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${row.pctReferral > 0 ? 'bg-violet-50 text-violet-700' : 'text-slate-400'}`}>
                            {row.pctReferral}%
                          </span>
                        ) : '—'}
                      </td>
                      {diagnosisGroupBy === 'doctor' && (
                        <>
                          <td className="p-4 text-center border-l border-slate-100 font-bold text-slate-800">
                            {row.totalMeds > 0 ? row.totalMeds : '—'}
                          </td>
                          <td className="p-4 text-center">
                            {row.totalMeds > 0 ? (
                              <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${row.pctInternal > 0 ? 'bg-amber-50 text-amber-700' : 'text-slate-400'}`}>
                                {row.pctInternal}%
                              </span>
                            ) : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300">
                  <tr className="font-bold">
                    <td className="p-4 text-slate-800">Total</td>
                    <td className="p-4 text-center text-slate-800">{diagnosisTable.totals.count}</td>
                    <td className="p-4 text-center border-l border-slate-200 text-emerald-700">{diagnosisTable.totals.pctPharmacy}%</td>
                    <td className="p-4 text-center text-blue-700">{diagnosisTable.totals.pctExams}%</td>
                    <td className="p-4 text-center text-violet-700">{diagnosisTable.totals.pctReferral}%</td>
                    {diagnosisGroupBy === 'doctor' && (
                      <>
                        <td className="p-4 text-center border-l border-slate-200 text-slate-800">{diagnosisTable.totals.totalMeds}</td>
                        <td className="p-4 text-center text-amber-700">{diagnosisTable.totals.pctInternal}%</td>
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'clinics' && (
        <div className="space-y-6">
          {/* HEADER */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-500" /> Capacidad Clínica por Especialidad
              </h3>
              <p className="text-base text-slate-500">Horas trabajadas vs horas contratadas en el periodo seleccionado</p>
            </div>
          </div>

          {/* NOTA EXPLICATIVA */}
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex gap-3 items-start">
            <div className="w-5 h-5 mt-0.5 shrink-0 rounded-full bg-blue-500 flex items-center justify-center text-white text-sm font-bold">i</div>
            <div className="text-base text-blue-800 leading-relaxed">
              <p className="font-bold mb-1">¿Cómo se calculan las horas?</p>
              <p>
                <span className="font-semibold">Horas Contratadas</span> = horas programadas de cada profesional según su horario semanal configurado, multiplicadas por los días del periodo seleccionado.<br />
                <span className="font-semibold">Horas Trabajadas</span> = tiempo estimado de atención en consulta para todas las citas registradas en el periodo.<br />
                <span className="font-semibold">% Utilización</span> = Horas Trabajadas ÷ Horas Contratadas × 100.
              </p>
            </div>
          </div>

          {/* KPI RESUMEN GLOBAL */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <motion.div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Total Contratadas</p>
              <h4 className="text-4xl font-bold text-slate-800 mt-2">{clinicCapacity.contractedHours.toFixed(1)}h</h4>
              <p className="text-sm text-slate-400 mt-1">Horas programadas en el periodo</p>
            </motion.div>
            <motion.div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
              <p className="text-sm font-bold text-blue-400 uppercase tracking-widest">Total Trabajadas</p>
              <h4 className="text-4xl font-bold text-blue-600 mt-2">{clinicCapacity.attendedHours.toFixed(1)}h</h4>
              <p className="text-sm text-slate-400 mt-1">Horas de consulta estimadas</p>
            </motion.div>
            <motion.div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Utilización Global</p>
              <h4 className={`text-4xl font-bold mt-2 ${clinicCapacity.percentage >= 80 ? 'text-emerald-600' : clinicCapacity.percentage >= 50 ? 'text-amber-600' : 'text-red-500'}`}>
                {clinicCapacity.percentage.toFixed(1)}%
              </h4>
              <div className="mt-3 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(clinicCapacity.percentage, 100)}%` }}
                  transition={{ duration: 1, ease: 'easeOut' }}
                  className={`h-full rounded-full ${clinicCapacity.percentage >= 80 ? 'bg-gradient-to-r from-emerald-500 to-emerald-400' : clinicCapacity.percentage >= 50 ? 'bg-gradient-to-r from-amber-500 to-amber-400' : 'bg-gradient-to-r from-red-500 to-red-400'}`}
                />
              </div>
            </motion.div>
          </div>

          {clinicCapacity.contractedHours === 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              <p className="text-sm text-amber-800 font-semibold">No se encontraron horarios semanales configurados para los profesionales. Suba el Excel de horarios en la sección de Administración para calcular las horas contratadas.</p>
            </div>
          )}

          {/* TABLA DESGLOSE POR PROFESIONAL */}
            {capacityByDoctor.length > 0 && (
              <>
              {(() => {
                const subtypes = getRecentSubtypes();
                if (subtypes.length === 0) return null;
                return (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                    <p className="text-sm font-bold text-amber-800 mb-2 flex items-center gap-2">
                      <Wand2 className="w-4 h-4" /> Subtipos descubiertos por Gemini
                    </p>
                    <p className="text-xs text-amber-700 mb-2">
                      Cuando Gemini clasifica un diagnóstico como "Otro", sugiere un subtipo. Estos se acumulan aquí para que la lista de "Otro" se haga más específica con el tiempo.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {subtypes.slice(0, 15).map(s => (
                        <span key={s.subtype} className="text-xs px-2.5 py-1 rounded-full bg-white border border-amber-200 text-amber-800 font-semibold">
                          {s.subtype} <span className="text-amber-500 font-normal">({s.occurrences})</span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b bg-slate-50/60">
                <h3 className="font-bold text-slate-800 text-base">Desglose por Profesional</h3>
                <p className="text-sm text-slate-400 mt-0.5">Métricas de horas trabajadas vs contratadas por médico</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-base">
                  <thead className="bg-slate-100 text-sm text-slate-500 uppercase font-bold tracking-widest">
                    <tr>
                      <th className="p-3 pl-5">Profesional</th>
                      <th className="p-3">Categoría</th>
                      <th className="p-3 text-right">Consultas Nuevas</th>
                      <th className="p-3 text-right">Reconsultas</th>
                      <th className="p-3 text-right">Horas Contratadas</th>
                      <th className="p-3 text-right">Horas Trabajadas</th>
                      <th className="p-3 text-right pr-5">% Utilización</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {capacityByDoctor.map(doc => {
                      const docPct = doc.contractedMin > 0 ? Math.min((doc.attendedMin / doc.contractedMin) * 100, 100) : 0;
                      return (
                        <tr key={doc.uid} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3 pl-5 font-bold text-slate-800">{doc.name}</td>
                           <td className="p-3 text-slate-500">
                             {(() => {
                               const cat = doctorDiagnosisCategories.get(doc.name);
                               if (!cat) return <span className="italic text-slate-300">Calculando...</span>;
                               return (
                                 <button
                                   type="button"
                                   onClick={() => setDiagnosisDetailModal({ open: true, doctorName: doc.name, category: cat })}
                                   className="inline-flex flex-col items-start gap-0.5 px-2 py-1 rounded-lg hover:bg-amber-50 transition-colors group"
                                 >
                                   {cat.kind === 'predefined' ? (
                                     <span className="text-sm font-bold text-blue-700 group-hover:text-blue-800">{cat.category}</span>
                                   ) : (
                                     <>
                                       <span className="text-xs font-bold text-slate-500 group-hover:text-amber-700">Otro</span>
                                       <span className="text-xs italic text-slate-400 group-hover:text-amber-600">({cat.subtype})</span>
                                     </>
                                   )}
                                 </button>
                               );
                             })()}
                           </td>
                          <td className="p-3 text-right text-emerald-600 font-semibold">{doc.newCount}</td>
                          <td className="p-3 text-right text-blue-600 font-semibold">{doc.reCount}</td>
                          <td className="p-3 text-right text-slate-600">{(doc.contractedMin / 60).toFixed(1)}h</td>
                          <td className="p-3 text-right font-bold text-blue-600">{(doc.attendedMin / 60).toFixed(1)}h</td>
                          <td className="p-3 text-right pr-5">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${docPct >= 80 ? 'bg-emerald-50 text-emerald-700' : docPct >= 50 ? 'bg-amber-50 text-amber-700' : doc.contractedMin > 0 ? 'bg-red-50 text-red-700' : 'text-slate-400'}`}>
                              {doc.contractedMin > 0 ? `${docPct.toFixed(1)}%` : '—'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-100 border-t-2 border-slate-300">
                    <tr className="font-bold">
                      <td className="p-3 pl-5 text-slate-800" colSpan={2}>Total General</td>
                      <td className="p-3 text-right text-emerald-700">{capacityByDoctor.reduce((acc, d) => acc + d.newCount, 0)}</td>
                      <td className="p-3 text-right text-blue-700">{capacityByDoctor.reduce((acc, d) => acc + d.reCount, 0)}</td>
                      <td className="p-3 text-right text-slate-700">{clinicCapacity.contractedHours.toFixed(1)}h</td>
                      <td className="p-3 text-right text-blue-700">{clinicCapacity.attendedHours.toFixed(1)}h</td>
                      <td className="p-3 text-right pr-5">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${clinicCapacity.percentage >= 80 ? 'bg-emerald-50 text-emerald-700' : clinicCapacity.percentage >= 50 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>
                          {clinicCapacity.percentage.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
            </>
          )}

          {/* TABLA: DESEMPEÑO DE FARMACIA POR PROFESIONAL */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden mt-6">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-brand-50/30">
              <div>
                <h3 className="text-base font-bold text-slate-800">Desempeño de Farmacia por Profesional</h3>
                <p className="text-sm text-slate-500 mt-1">Porcentaje de recetas emitidas utilizando medicamentos del inventario interno</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="p-4 text-sm text-slate-500 font-bold uppercase tracking-widest border-r border-slate-200">Profesional</th>
                    <th className="p-4 text-sm text-slate-500 font-bold uppercase tracking-widest text-center" colSpan={2}>Nuevas Consultas</th>
                    <th className="p-4 text-sm text-slate-500 font-bold uppercase tracking-widest text-center border-l border-slate-200" colSpan={2}>Reconsultas</th>
                  </tr>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="p-3 border-r border-slate-200"></th>
                    <th className="p-3 text-sm text-slate-500 font-bold uppercase tracking-widest text-center">Cantidad</th>
                    <th className="p-3 text-sm text-slate-500 font-bold uppercase tracking-widest text-center">Farmacia Interna</th>
                    <th className="p-3 text-sm text-slate-500 font-bold uppercase tracking-widest text-center border-l border-slate-200">Cantidad</th>
                    <th className="p-3 text-sm text-slate-500 font-bold uppercase tracking-widest text-center">Farmacia Interna</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pharmacyUtilizationByDoctor.map((d, idx) => {
                    const newPct = d.newCount > 0 ? Math.round((d.newWithPharmacy / d.newCount) * 100) : 0;
                    const rePct = d.reCount > 0 ? Math.round((d.reWithPharmacy / d.reCount) * 100) : 0;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-4 text-sm font-bold text-slate-800 border-r border-slate-100">{d.name}</td>
                        
                        <td className="p-4 text-center font-medium text-slate-600">{d.newCount}</td>
                        <td className="p-4 text-center">
                          {d.newCount > 0 ? (
                            <span title="Porcentaje informativo; sin meta configurada" className={`inline-flex items-center px-2.5 py-1 rounded-full text-sm font-bold ${REPORT_TONE_STYLES.neutral.badge}`}>
                              {newPct}%
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="p-4 text-center font-medium text-slate-600 border-l border-slate-100">{d.reCount}</td>
                        <td className="p-4 text-center">
                          {d.reCount > 0 ? (
                            <span title="Porcentaje informativo; sin meta configurada" className={`inline-flex items-center px-2.5 py-1 rounded-full text-sm font-bold ${REPORT_TONE_STYLES.neutral.badge}`}>
                              {rePct}%
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {pharmacyUtilizationByDoctor.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">No hay datos de farmacia para los profesionales en este periodo</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'secretary' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-500" /> Citas y responsables
              </h3>
              <p className="text-base text-slate-500">
                Citas del período con el usuario que las creó, confirmó, cobró y registró el ingreso.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
              <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                Creada por
                <select
                  aria-label="Filtrar citas por usuario que las creó"
                  value={appointmentCreatorFilter}
                  onChange={event => setAppointmentCreatorFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-slate-700"
                >
                  <option value="all">Todos</option>
                  {appointmentUserOptions.map(item => <option key={item.uid} value={item.uid}>{item.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                Confirmada por
                <select
                  aria-label="Filtrar citas por usuario que las confirmó"
                  value={appointmentConfirmedFilter}
                  onChange={event => setAppointmentConfirmedFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-slate-700"
                >
                  <option value="all">Todos</option>
                  {appointmentUserOptions.map(item => <option key={item.uid} value={item.uid}>{item.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                Cobrada por
                <select
                  aria-label="Filtrar citas por usuario que las cobró"
                  value={appointmentPaidFilter}
                  onChange={event => setAppointmentPaidFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-slate-700"
                >
                  <option value="all">Todos</option>
                  {appointmentUserOptions.map(item => <option key={item.uid} value={item.uid}>{item.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                Ingreso por
                <select
                  aria-label="Filtrar citas por usuario que registró el ingreso"
                  value={appointmentCheckedInFilter}
                  onChange={event => setAppointmentCheckedInFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-slate-700"
                >
                  <option value="all">Todos</option>
                  {appointmentUserOptions.map(item => <option key={item.uid} value={item.uid}>{item.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                Médico
                <select
                  aria-label="Filtrar citas por médico"
                  value={appointmentDoctorFilter}
                  onChange={event => setAppointmentDoctorFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-slate-700"
                >
                  <option value="all">Todos</option>
                  {appointmentDoctorOptions.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                Estado
                <select
                  aria-label="Filtrar citas por estado"
                  value={appointmentStatusFilter}
                  onChange={event => setAppointmentStatusFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold normal-case tracking-normal text-slate-700"
                >
                  <option value="all">Todos</option>
                  {appointmentStatusOptions.map(status => (
                    <option key={status} value={status}>{APPOINTMENT_STATUS_LABELS[status] || status}</option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={clearAppointmentFilters}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
                >
                  Limpiar filtros
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Citas del período</p>
              <p className="mt-1 text-3xl font-bold text-blue-900">{formatNumber(appointments.length)}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Finalizadas</p>
              <p className="mt-1 text-3xl font-bold text-emerald-900">{formatNumber(appointments.filter(a => a.status === 'completed').length)}</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Usuarios con actividad</p>
              <p className="mt-1 text-3xl font-bold text-amber-900">{formatNumber(appointmentAuditSummary.length)}</p>
              <p className="mt-1 text-xs font-semibold text-amber-700">Crearon, confirmaron, cobraron o registraron ingreso</p>
            </div>
          </div>

          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h4 className="font-bold text-slate-800">Actividad por usuario</h4>
              <p className="text-sm text-slate-500">Conteo de citas creadas, confirmadas, cobradas y con ingreso registrado.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="p-4">Usuario</th>
                    <th className="p-4 text-center">Creadas</th>
                    <th className="p-4 text-center">Confirmadas</th>
                    <th className="p-4 text-center">Cobradas</th>
                    <th className="p-4 text-center">Ingresos</th>
                    <th className="p-4 text-center">Canceladas</th>
                    <th className="p-4 text-center">No asistió</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointmentAuditSummary.map(item => (
                    <tr key={item.uid} className="hover:bg-slate-50">
                      <td className="p-4 font-semibold text-slate-800">{item.name}</td>
                      <td className="p-4 text-center font-bold text-slate-700">{formatNumber(item.created)}</td>
                      <td className="p-4 text-center text-slate-600">{formatNumber(item.confirmed)}</td>
                      <td className="p-4 text-center text-slate-600">{formatNumber(item.paid)}</td>
                      <td className="p-4 text-center text-slate-600">{formatNumber(item.checkedIn)}</td>
                      <td className="p-4 text-center text-rose-700">{formatNumber(item.cancelled)}</td>
                      <td className="p-4 text-center text-amber-700">{formatNumber(item.noShow)}</td>
                    </tr>
                  ))}
                  {appointmentAuditSummary.length === 0 && (
                    <tr><td colSpan={7} className="p-8 text-center text-slate-500">No hay actividad de citas para este período.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h4 className="font-bold text-slate-800">Detalle de citas</h4>
              <p className="text-sm text-slate-500">Trazabilidad por cita. Los usuarios se muestran por nombre; si no existen, se muestra su identificador.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="p-4">Fecha</th>
                    <th className="p-4">Creada el</th>
                    <th className="p-4">Paciente</th>
                    <th className="p-4">Médico</th>
                    <th className="p-4">Estado</th>
                    <th className="p-4">Creada por</th>
                    <th className="p-4">Confirmada por</th>
                    <th className="p-4">Cobrada por</th>
                    <th className="p-4">Ingreso por</th>
                    <th className="p-4">Origen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedAppointmentsForAudit.map(appointment => {
                    const date = appointmentToDate(appointment.date);
                    const createdAt = appointmentToDate(appointment.createdAt);
                    return (
                      <tr key={appointment.id} className="hover:bg-slate-50">
                        <td className="p-4 text-slate-600">
                          {date ? date.toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                        </td>
                        <td className="p-4 text-slate-600">
                          {createdAt ? createdAt.toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                        </td>
                        <td className="p-4 font-semibold text-slate-800">{appointment.patientName || 'Paciente sin nombre'}</td>
                        <td className="p-4 text-slate-600">{appointment.doctorName || 'Sin médico'}</td>
                        <td className="p-4">
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                            {APPOINTMENT_STATUS_LABELS[appointment.status] || appointment.status}
                          </span>
                        </td>
                        <td className="p-4 text-slate-600">{appointment.createdBy ? (userNameById.get(appointment.createdBy) || appointment.createdBy) : 'Sin dato'}</td>
                        <td className="p-4 text-slate-600">{appointment.confirmedBy ? (userNameById.get(appointment.confirmedBy) || appointment.confirmedBy) : '—'}</td>
                        <td className="p-4 text-slate-600">{appointment.paidBy ? (userNameById.get(appointment.paidBy) || appointment.paidBy) : '—'}</td>
                        <td className="p-4 text-slate-600">{appointment.checkedInBy ? (userNameById.get(appointment.checkedInBy) || appointment.checkedInBy) : '—'}</td>
                        <td className="p-4 text-slate-600">{patientOriginById.get(appointment.patientId) || 'Sin dato'}</td>
                      </tr>
                    );
                  })}
                  {filteredAppointmentsForAudit.length === 0 && (
                    <tr><td colSpan={10} className="p-8 text-center text-slate-500">No hay citas para este filtro.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-slate-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-slate-500">
                Mostrando{' '}
                <span className="font-bold text-slate-700">
                  {filteredAppointmentsForAudit.length
                    ? (appointmentDetailCurrentPage - 1) * APPOINTMENT_AUDIT_PAGE_SIZE + 1
                    : 0}–{Math.min(appointmentDetailCurrentPage * APPOINTMENT_AUDIT_PAGE_SIZE, filteredAppointmentsForAudit.length)}
                </span>{' '}
                de <span className="font-bold text-slate-700">{formatNumber(filteredAppointmentsForAudit.length)}</span> citas
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAppointmentDetailPage(page => Math.max(1, page - 1))}
                  disabled={appointmentDetailCurrentPage === 1}
                  aria-label="Página anterior de citas"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Anterior
                </button>
                {appointmentDetailPageNumbers.map(page => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setAppointmentDetailPage(page)}
                    aria-label={`Ir a la página ${page} de citas`}
                    aria-current={page === appointmentDetailCurrentPage ? 'page' : undefined}
                    className={`h-8 min-w-8 rounded-lg px-2 text-xs font-bold transition-colors ${
                      page === appointmentDetailCurrentPage
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAppointmentDetailPage(page => Math.min(appointmentDetailTotalPages, page + 1))}
                  disabled={appointmentDetailCurrentPage === appointmentDetailTotalPages}
                  aria-label="Página siguiente de citas"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Siguiente <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'quality' && (
        <div className="space-y-6">
          <div className="space-y-4">
            <div className="min-w-0">
              <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-500" /> Control de Calidad de Datos</h3>
              <p className="text-base text-slate-500">Pacientes llegados • DPI enmascarado en menores de 18</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {/* Filtro por especialidad (objetivo + neurología general) */}
              <div className="flex min-w-0 items-center gap-2 bg-white border border-brand-200 rounded-xl px-3 py-2.5">
                <Stethoscope className="w-4 h-4 shrink-0 text-brand-500" />
                <select
                  aria-label="Filtrar calidad por especialidad"
                  value={qualitySpecialtyFilter}
                  onChange={e => setQualitySpecialtyFilter(e.target.value)}
                  className="min-w-0 w-full text-sm font-bold text-slate-700 bg-transparent outline-none cursor-pointer"
                >
                  <option value="all">Todas las especialidades</option>
                  <option value="epilepsia">Epilepsia</option>
                  <option value="parkinson">Parkinson</option>
                  <option value="dolor">Dolor Agudo</option>
                  <option value="tumor">Tumores Cerebrales</option>
                  <option value="neurologia_general">Neurología General</option>
                </select>
              </div>
              {qualityData.operators.length > 0 && (
                <div className="flex min-w-0 items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5">
                  <Filter className="w-4 h-4 shrink-0 text-slate-400" />
                  <select
                    aria-label="Filtrar calidad por operador"
                    value={qualityOperatorFilter}
                    onChange={e => setQualityOperatorFilter(e.target.value)}
                    className="min-w-0 w-full text-sm font-bold text-slate-700 bg-transparent outline-none cursor-pointer"
                  >
                    <option value="">Todos los operadores</option>
                    {qualityData.operators.map(op => (
                      <option key={op} value={op}>{op}</option>
                    ))}
                  </select>
                </div>
              )}
              <button onClick={handleExportQuality} className="min-h-11 px-4 py-2 text-sm font-bold rounded-xl bg-slate-900 text-white flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors">
                <Download className="w-4 h-4 shrink-0" /> Exportar Excel
              </button>
            </div>
          </div>

          {/* --- TABLERO DE CONTROL DE CALIDAD --- */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b bg-gradient-to-r from-brand-50 to-emerald-50">
              <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-brand-600" /> Tablero de Control de Calidad
              </h4>
              <p className="text-sm text-slate-500 mt-0.5">Resumen de indicadores clave del periodo</p>
            </div>
            <div className="p-5 space-y-5">
              {/* Fila 4: Distribución por especialidad objetivo */}
              <div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-brand-500" /> Distribución de consultas por especialidad objetivo
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {qualityControlMetrics.targetBySpecialty.map(spec => (
                    <div key={spec.label} className="bg-white rounded-xl p-3 border border-slate-200">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest truncate">{spec.label}</p>
                      <h4 className="text-xl font-bold text-slate-800 mt-1">{spec.percentage.toFixed(1)}%</h4>
                      <p className="text-[10px] text-slate-400 mt-0.5">{spec.count} consultas</p>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>

          {/* Gráfico de evolución de la meta mensual */}
          <ConsultationGoalsComparison
            consultationGoals={consultationGoals}
            reportYear={reportYear}
            startDate={startDate}
          />

          {/* KPI Severity Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <button onClick={() => setQualitySeverityFilter('all')} className={`rounded-2xl p-5 border transition-all text-left ${qualitySeverityFilter === 'all' ? 'bg-slate-900 text-white border-slate-900 shadow-lg' : 'bg-white border-slate-200 hover:border-slate-400'}`}>
              <p className={`text-sm uppercase tracking-widest font-bold ${qualitySeverityFilter === 'all' ? 'text-slate-300' : 'text-slate-400'}`}>Total Perfiles Creados</p>
              <h4 className={`text-3xl font-bold mt-1 ${qualitySeverityFilter === 'all' ? 'text-white' : 'text-slate-800'}`}>{qualityData.total}</h4>
            </button>
            <button onClick={() => setQualitySeverityFilter('critical')} className={`rounded-2xl p-5 border transition-all text-left ${qualitySeverityFilter === 'critical' ? 'bg-red-600 text-white border-red-600 shadow-lg' : 'bg-red-50 border-red-100 hover:border-red-300'}`}>
              <p className={`text-sm uppercase tracking-widest font-bold flex items-center gap-1 ${qualitySeverityFilter === 'critical' ? 'text-red-200' : 'text-red-400'}`}><AlertTriangle className="w-3 h-3" /> Críticos</p>
              <h4 className={`text-3xl font-bold mt-1 ${qualitySeverityFilter === 'critical' ? 'text-white' : 'text-red-700'}`}>{qualityData.critical}</h4>
              <p className={`text-sm mt-1 ${qualitySeverityFilter === 'critical' ? 'text-red-200' : 'text-red-400'}`}>3+ campos faltantes</p>
            </button>
            <button onClick={() => setQualitySeverityFilter('alert')} className={`rounded-2xl p-5 border transition-all text-left ${qualitySeverityFilter === 'alert' ? 'bg-amber-500 text-white border-amber-500 shadow-lg' : 'bg-amber-50 border-amber-100 hover:border-amber-300'}`}>
              <p className={`text-sm uppercase tracking-widest font-bold ${qualitySeverityFilter === 'alert' ? 'text-amber-100' : 'text-amber-400'}`}>Alertas</p>
              <h4 className={`text-3xl font-bold mt-1 ${qualitySeverityFilter === 'alert' ? 'text-white' : 'text-amber-700'}`}>{qualityData.alert}</h4>
              <p className={`text-sm mt-1 ${qualitySeverityFilter === 'alert' ? 'text-amber-100' : 'text-amber-400'}`}>1-2 campos faltantes</p>
            </button>
            <button onClick={() => setQualitySeverityFilter('ok')} className={`rounded-2xl p-5 border transition-all text-left ${qualitySeverityFilter === 'ok' ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg' : 'bg-emerald-50 border-emerald-100 hover:border-emerald-300'}`}>
              <p className={`text-sm uppercase tracking-widest font-bold flex items-center gap-1 ${qualitySeverityFilter === 'ok' ? 'text-emerald-200' : 'text-emerald-400'}`}><CheckCircle2 className="w-3 h-3" /> Completos</p>
              <h4 className={`text-3xl font-bold mt-1 ${qualitySeverityFilter === 'ok' ? 'text-white' : 'text-emerald-700'}`}>{qualityData.ok}</h4>
              <p className={`text-sm mt-1 ${qualitySeverityFilter === 'ok' ? 'text-emerald-200' : 'text-emerald-400'}`}>0 campos faltantes</p>
            </button>
          </div>

          {/* Table */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-base">
                <thead className="bg-slate-100 text-slate-500 uppercase font-bold tracking-widest">
                  <tr>
                    <th className="p-4 w-8">Sev.</th>
                    <th className="p-4">Paciente</th>
                    <th className="p-4">DPI</th>
                    <th className="p-4">Edad</th>
                    <th className="p-4">Médico</th>
                    <th className="p-4">Registrado por</th>
                    <th className="p-4">Campos Faltantes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {qualityData.items.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-slate-400">No hay datos para este filtro</td></tr>
                  ) : qualityData.items.map(({ appointment, patient, missing, severity, age, dpi, registeredBy }) => (
                    <tr key={appointment.id} className={`transition-colors ${severity === 'critical' ? 'bg-red-50/50' : severity === 'alert' ? 'bg-amber-50/30' : ''}`}>
                      <td className="p-4">
                        {severity === 'critical' && <span className="w-3 h-3 rounded-full bg-red-500 block" title="Crítico" />}
                        {severity === 'alert' && <span className="w-3 h-3 rounded-full bg-amber-400 block" title="Alerta" />}
                        {severity === 'ok' && <span className="w-3 h-3 rounded-full bg-emerald-400 block" title="Completo" />}
                      </td>
                      <td className="p-4 text-base font-semibold text-slate-800">{appointment.patientName || patient?.fullName || '—'}</td>
                      <td className="p-4 font-mono text-slate-600">{dpi}</td>
                      <td className="p-4 text-slate-600">{age ?? '—'}</td>
                      <td className="p-4 text-slate-600">{appointment.doctorName || '—'}</td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-sm font-semibold">
                          {registeredBy}
                        </span>
                      </td>
                      <td className="p-4">
                        {missing.length === 0 ? (
                          <span className="text-emerald-600 text-sm font-bold flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Completo</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {missing.map(f => (
                              <span key={f} className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${severity === 'critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{f}</span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* MATRIZ ISO — Integrada al Control de Calidad */}
          <div className="border-t-2 border-slate-200 pt-6 mt-2">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><Activity className="w-5 h-5 text-blue-500" /> Matriz ISO Semanal</h3>
                <p className="text-base text-slate-500">Casos ingresados vs críticos por semana ISO</p>
              </div>
              <button onClick={handleExportMatrix} className="px-4 py-2 text-base font-bold rounded-xl bg-slate-900 text-white flex items-center gap-2">
                <Download className="w-4 h-4" /> Exportar Excel
              </button>
            </div>

            {/* Selector de vista + gráfico Semana ISO (J1-J2) */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 mb-6">
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Vista:</span>
                {[
                  { key: 'all', label: 'Todas' },
                  { key: 'epilepsia', label: 'Epilepsia' },
                  { key: 'parkinson', label: 'Parkinson' },
                  { key: 'tumor', label: 'Tumores Cerebrales' },
                  { key: 'dolor', label: 'Dolor Agudo' },
                  { key: 'neurologia_general', label: 'Neurología General' },
                ].map(v => (
                  <button
                    key={v.key}
                    onClick={() => setIsoChartView(v.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                      isoChartView === v.key
                        ? 'bg-brand-600 text-white border-brand-600 shadow-md'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-brand-300'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              {isoChartData.length === 0 ? (
                <p className="text-xs text-slate-400 italic py-6 text-center">No hay datos para esta vista.</p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={isoChartData} margin={{ top: 20, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="week" tick={{ fontSize: 12, fontWeight: 600 }} stroke="#64748b" />
                    <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" allowDecimals={false} />
                    <Tooltip
                      labelFormatter={(label: string) => `Semana ISO: ${label}`}
                      formatter={(value: number) => [`${value} consultas`, 'Atendidas']}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {isoChartData.map((_, idx) => (
                        <Cell key={idx} fill="#2563eb" />
                      ))}
                      <LabelList dataKey="count" position="top" style={{ fontSize: 13, fontWeight: 700, fill: '#1e293b' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
              <p className="text-[10px] text-slate-400 mt-2">
                Consultas por semana ISO — {isoChartView === 'all' ? 'Todas las especialidades' : isoChartView === 'neurologia_general' ? 'Neurología General' : isoChartView}. Las etiquetas muestran el total de consultas.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden h-fit">
                <div className="p-4 border-b bg-slate-50 text-sm font-bold uppercase tracking-widest text-slate-500">Resumen por Semanas</div>
                <div className="max-h-[500px] overflow-y-auto custom-scrollbar">
                  <table className="w-full text-left text-base">
                    <thead className="bg-slate-100 text-slate-500 uppercase font-bold tracking-widest sticky top-0">
                      <tr>
                        <th className="p-4">Semana</th>
                        <th className="p-4">Total</th>
                        <th className="p-4">Críticos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {matrixByWeek.length === 0 ? (
                        <tr><td colSpan={3} className="p-8 text-center text-slate-400">No hay datos</td></tr>
                      ) : matrixByWeek.map(item => (
                        <tr
                          key={item.week}
                          onClick={() => setSelectedMatrixWeek(item.week)}
                          className={`text-slate-600 cursor-pointer hover:bg-slate-50 transition-colors ${selectedMatrixWeek === item.week ? 'bg-brand-50' : ''}`}
                        >
                          <td className="p-4 text-base font-semibold text-slate-800">{item.week}</td>
                          <td className="p-4">{item.total}</td>
                          <td className="p-4 text-red-500 font-semibold">{item.critical}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-2 space-y-6">
                {selectedMatrixWeekData ? (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
                        <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Total Pacientes</p>
                        <h4 className="text-3xl font-bold text-slate-800 mt-1">{selectedMatrixWeekData.total}</h4>
                      </div>
                      <div className="bg-red-50 p-5 rounded-3xl border border-red-100 shadow-sm">
                        <p className="text-sm font-bold text-red-400 uppercase tracking-widest">Críticos</p>
                        <h4 className="text-3xl font-bold text-red-800 mt-1">{selectedMatrixWeekData.critical}</h4>
                      </div>
                      <div className="bg-amber-50 p-5 rounded-3xl border border-amber-100 shadow-sm">
                        <p className="text-sm font-bold text-amber-400 uppercase tracking-widest">Alertas</p>
                        <h4 className="text-3xl font-bold text-amber-800 mt-1">{selectedMatrixWeekData.alert}</h4>
                      </div>
                    </div>
                    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-4 border-b bg-slate-50 text-sm font-bold uppercase tracking-widest text-slate-500">Detalle de la Semana {selectedMatrixWeek}</div>
                      <div className="p-6 space-y-6">
                        <div>
                          <h5 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2"><Users className="w-4 h-4 text-brand-500" /> Pacientes Registrados</h5>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {selectedMatrixWeekData.patients.slice(0, 10).map(p => (
                              <div key={p.id} className="p-3 bg-slate-50 rounded-xl flex items-center justify-between">
                                <span className="text-base font-semibold text-slate-700 truncate mr-2">{p.fullName}</span>
                                <span className={`text-sm px-2 py-0.5 rounded-full ${getMissingFields(p).length >= 5 ? 'bg-red-100 text-red-600' : getMissingFields(p).length >= 3 ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'}`}>
                                  {getMissingFields(p).length} campos faltantes
                                </span>
                              </div>
                            ))}
                            {selectedMatrixWeekData.patients.length > 10 && (
                              <p className="text-sm text-slate-400 text-center col-span-2">Y {selectedMatrixWeekData.patients.length - 10} pacientes más...</p>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                          <div>
                            <h5 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2"><BarChart3 className="w-4 h-4 text-blue-500" /> Consultas</h5>
                            <p className="text-3xl font-bold text-slate-800">{selectedMatrixWeekData.consultations.length}</p>
                            <p className="text-sm text-slate-400 uppercase font-bold tracking-widest">Atendidas en la semana</p>
                          </div>
                          <div>
                            <h5 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2"><Calendar className="w-4 h-4 text-emerald-500" /> Citas Agendadas</h5>
                            <p className="text-3xl font-bold text-slate-800">{selectedMatrixWeekData.appointments.length}</p>
                            <p className="text-sm text-slate-400 uppercase font-bold tracking-widest">Total citas en agenda</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 p-20 text-center">
                    <Activity className="w-12 h-12 text-slate-300 mb-4" />
                    <p className="text-slate-500 font-bold">Selecciona una semana de la lista para ver el desglose detallado</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <CleanExternalMedicines />
        </div>
      )}


      {activeTab === 'medicines' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><Pill className="w-5 h-5 text-violet-500" /> Incidencia de Medicamentos</h3>
              <p className="text-base text-slate-500">Frecuencia de prescripción por molécula, proveedor y médico</p>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={handleExportPrescriptionsDetail} className="px-4 py-2 text-base font-bold rounded-xl bg-emerald-600 text-white flex items-center gap-2 hover:bg-emerald-700 transition">
                <FileSpreadsheet className="w-4 h-4" /> Recetas Detalladas
              </button>
              <button onClick={handleExportMedicines} className="px-4 py-2 text-base font-bold rounded-xl bg-slate-900 text-white flex items-center gap-2">
                <Download className="w-4 h-4" /> Exportar Excel
              </button>
            </div>
          </div>

          {/* ===== NORMALIZATION SECTION (FIRST) ===== */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b bg-slate-50/60 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                  <Wand2 className="w-4 h-4 text-violet-500" /> Normalización de Medicamentos
                </h3>
                <p className="text-sm text-slate-400 mt-0.5">Detecta nombres duplicados y unifica conteos automáticamente</p>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
                <button onClick={() => setNormSubView('detect')} className={`px-3 py-1.5 rounded-lg text-sm font-bold transition ${normSubView === 'detect' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                  <Unlink className="w-3 h-3 inline mr-1" /> Duplicados ({duplicateClusters.filter(c => !c.hasRule && !normIgnoredClusters.includes(c.variants.map(v => v.name).sort().join('|'))).length})
                </button>
                <button onClick={() => setNormSubView('rules')} className={`px-3 py-1.5 rounded-lg text-sm font-bold transition ${normSubView === 'rules' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                  <Link2 className="w-3 h-3 inline mr-1" /> Reglas ({normRules.filter(r => r.status === 'approved').length})
                </button>
              </div>
            </div>

            {normSubView === 'detect' && (
              <div className="p-5 space-y-4">
                {duplicateClusters.filter(c => !c.hasRule && !normIgnoredClusters.includes(c.variants.map(v => v.name).sort().join('|'))).length === 0 ? (
                  <div className="text-center py-10">
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                    <p className="text-base font-bold text-slate-700">No se detectaron duplicados</p>
                    <p className="text-base text-slate-400 mt-1">Todos los nombres de medicamentos parecen ser únicos</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {duplicateClusters
                      .filter(c => !c.hasRule && !normIgnoredClusters.includes(c.variants.map(v => v.name).sort().join('|')))
                      .map((cluster, idx) => {
                        const clusterId = cluster.variants.map(v => v.name).sort().join('|');
                        const activeCanonical = normManualCanonicalMap[clusterId] || cluster.canonicalCandidate;
                        return (
                          <div key={clusterId} className="border border-amber-200 bg-amber-50/30 rounded-2xl p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1">
                                <p className="text-base font-bold text-slate-800 mb-2 flex items-center gap-2">
                                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                                  Posible duplicado ({cluster.variants.length} variantes, {cluster.totalCount} recetas)
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {cluster.variants.map(v => (
                                    <button
                                      key={v.name}
                                      onClick={() => setNormManualCanonicalMap(prev => ({ ...prev, [clusterId]: v.name }))}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-sm font-bold border cursor-pointer hover:shadow-sm transition ${v.name === activeCanonical ? 'bg-violet-100 text-violet-800 border-violet-300' : 'bg-white text-slate-600 border-slate-200'}`}
                                    >
                                      {v.name === activeCanonical && <Check className="w-3 h-3" />}
                                      {v.name} <span className="text-slate-400">×{v.count}</span>
                                    </button>
                                  ))}
                                </div>
                                <p className="text-sm text-slate-500 mt-2">
                                  Canónico: <strong className="text-violet-700">{activeCanonical}</strong>
                                </p>
                              </div>
                              <div className="flex flex-col gap-2 shrink-0">
                                <button
                                  disabled={normSaving}
                                  onClick={async () => {
                                    setNormSaving(true);
                                    try {
                                      await medicineNormalizationService.approveCluster(
                                        activeCanonical,
                                        cluster.variants.map(v => v.name),
                                        'admin'
                                      );
                                      toast.success(`Normalizado: ${cluster.variants.length} variantes → "${activeCanonical}"`);
                                      await refreshNormRules();
                                    } catch (e) {
                                      console.error(e);
                                      toast.error('Error al guardar la regla');
                                    }
                                    setNormSaving(false);
                                  }}
                                  className="px-3 py-2 text-sm font-bold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" /> Aprobar
                                </button>
                                <button
                                  disabled={normSaving}
                                  onClick={async () => {
                                    setNormSaving(true);
                                    try {
                                      await medicineNormalizationService.rejectCluster(
                                        cluster.variants.map(v => v.name),
                                        'admin'
                                      );
                                      toast.success('Duplicado descartado permanentemente');
                                      setNormIgnoredClusters(prev => [...prev, clusterId]);
                                      await refreshNormRules();
                                    } catch (e) {
                                      console.error(e);
                                      toast.error('Error al descartar');
                                    }
                                    setNormSaving(false);
                                  }}
                                  className="px-3 py-2 text-sm font-bold rounded-xl bg-slate-200 text-slate-600 hover:bg-slate-300 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <X className="w-3 h-3" /> Descartar
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                    })}
                  </div>
                )}

                {/* Manual Rule */}
                <div className="border-t border-slate-200 pt-4 mt-4">
                  <p className="text-sm font-bold text-slate-600 mb-3">Agregar regla manual</p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[150px]">
                      <label className="text-sm text-slate-400 font-bold uppercase tracking-widest block mb-1">Nombre incorrecto</label>
                      <input value={normManualDirty} onChange={e => setNormManualDirty(e.target.value)} placeholder="ej: propanolol 40mg" className="w-full text-sm px-3 py-2 rounded-xl border border-slate-200 bg-white" />
                    </div>
                    <div className="text-slate-400 text-xl font-bold pb-1">→</div>
                    <div className="flex-1 min-w-[150px]">
                      <label className="text-sm text-slate-400 font-bold uppercase tracking-widest block mb-1">Nombre correcto</label>
                      <input value={normManualCanonicalText} onChange={e => setNormManualCanonicalText(e.target.value)} placeholder="ej: Propranolol 40mg" className="w-full text-sm px-3 py-2 rounded-xl border border-slate-200 bg-white" />
                    </div>
                    <button
                      disabled={!normManualDirty.trim() || !normManualCanonicalText.trim() || normSaving}
                      onClick={async () => {
                        setNormSaving(true);
                        try {
                          await medicineNormalizationService.approveCluster(normManualCanonicalText.trim(), [normManualDirty.trim()], 'admin');
                          toast.success('Regla manual agregada');
                          setNormManualDirty('');
                          setNormManualCanonicalText('');
                          await refreshNormRules();
                        } catch (e) {
                          toast.error('Error al guardar');
                        }
                        setNormSaving(false);
                      }}
                      className="px-4 py-2 text-sm font-bold rounded-xl bg-violet-600 text-white hover:bg-violet-700 transition disabled:opacity-50"
                    >
                      Agregar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {normSubView === 'rules' && (
              <div className="p-5">
                {normRules.filter(r => r.status === 'approved').length === 0 ? (
                  <div className="text-center py-10">
                    <Link2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-base font-bold text-slate-700">No hay reglas aprobadas</p>
                    <p className="text-sm text-slate-400 mt-1">Detecta duplicados y apruébalos para crear reglas</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-base">
                      <thead className="bg-slate-100 text-sm text-slate-500 uppercase font-bold tracking-widest">
                        <tr>
                          <th className="p-3">Nombre Original</th>
                          <th className="p-3">→ Nombre Normalizado</th>
                          <th className="p-3 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {normRules.filter(r => r.status === 'approved').map(rule => (
                          <tr key={rule.id} className="hover:bg-slate-50 transition-colors">
                            <td className="p-3">
                              <span className="inline-flex items-center px-2 py-0.5 bg-red-50 text-red-700 rounded text-sm font-bold border border-red-200 line-through">{rule.dirtyName}</span>
                            </td>
                            <td className="p-3">
                              <span className="inline-flex items-center px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded text-sm font-bold border border-emerald-200">{rule.canonicalName}</span>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                onClick={async () => {
                                  try {
                                    await medicineNormalizationService.deleteRule(rule.id);
                                    toast.success('Regla eliminada');
                                    await refreshNormRules();
                                  } catch (e) {
                                    toast.error('Error al eliminar');
                                  }
                                }}
                                className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50 transition"
                                title="Eliminar regla"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* FILTER BAR */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-base text-slate-500 font-bold">
              <Filter className="w-4 h-4" /> Filtros:
            </div>
            <select value={medFilterDoctor} onChange={e => setMedFilterDoctor(e.target.value)} className="text-sm font-bold px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="">Todos los médicos</option>
              {doctors.map(d => (
                <option key={d.uid} value={d.uid}>{d.name}</option>
              ))}
            </select>
            <select value={medFilterSpecialty} onChange={e => setMedFilterSpecialty(e.target.value)} className="text-sm font-bold px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="">Todas las especialidades</option>
              {specialtiesList.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select value={medFilterMolecule} onChange={e => setMedFilterMolecule(e.target.value)} className="text-sm font-bold px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="">Todas las moléculas</option>
              {moleculesList.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            {(medFilterDoctor || medFilterSpecialty || medFilterMolecule) && (
              <button onClick={() => { setMedFilterDoctor(''); setMedFilterSpecialty(''); setMedFilterMolecule(''); }} className="text-sm text-red-500 font-bold underline">Limpiar filtros</button>
            )}
            <span className="ml-auto text-sm text-slate-400 font-bold">{formatNumber(filteredMedicineStats.totalItems)} items</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-900 uppercase tracking-widest">{periodLabel}</p>
              <p className="text-base font-bold text-slate-400 uppercase tracking-widest mt-1">Externos</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(filteredMedicineStats.externalItems)}</h3>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-900 uppercase tracking-widest">{periodLabel}</p>
              <p className="text-base font-bold text-slate-400 uppercase tracking-widest mt-1">Inventario</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(filteredMedicineStats.internalItems)}</h3>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-900 uppercase tracking-widest">{periodLabel}</p>
              <p className="text-base font-bold text-slate-400 uppercase tracking-widest mt-1">Total Items</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(filteredMedicineStats.totalItems)}</h3>
            </div>
          </div>

          {/* Incidence Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="flex flex-col gap-4">
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden border-2 border-violet-100">
                <div className="p-4 border-b bg-violet-50">
                  <p className="text-sm font-bold text-violet-900 uppercase tracking-widest">{periodLabel}</p>
                  <p className="text-base font-bold uppercase tracking-widest text-violet-700 mt-1">Top Productos Internos Más Recetados</p>
                  <p className="text-sm text-violet-500 font-normal mt-1">Productos de inventario propio con mayor número de prescripciones en el periodo.</p>
                </div>
                <div className="max-h-[500px] overflow-y-auto custom-scrollbar">
                  <table className="w-full text-left text-base">
                    <thead className="bg-slate-100 text-slate-500 uppercase font-bold tracking-widest sticky top-0">
                      <tr>
                        <th className="p-3">#</th>
                        <th className="p-3">Producto</th>
                        <th className="p-3 text-right">Incidencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMedicineStats.internalMedicines.slice(0, 50).map((item, idx) => (
                        <tr key={item.name} className="hover:bg-violet-100 transition-colors cursor-pointer" onClick={() => setSelectedMedicationForModal({name: item.name, isExternal: false})}>
                          <td className="p-3 text-sm text-slate-400 font-mono">{idx + 1}</td>
                          <td className="p-3 text-base font-semibold text-slate-700">{item.name}</td>
                          <td className="p-3 text-right">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 font-bold text-sm">{item.count} veces</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <details className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <summary className="p-3 cursor-pointer bg-slate-50 text-base font-bold text-slate-600 hover:bg-slate-100 transition-colors flex items-center justify-between outline-none">
                  <div>
                    <span className="block text-base">Productos Internos Menos Recetados</span>
                    <span className="block text-sm text-slate-400 font-normal mt-0.5">Productos con la menor cantidad de prescripciones.</span>
                  </div>
                  <span className="text-sm font-normal text-slate-400 group-open:hidden whitespace-nowrap ml-2">(Click para desplegar)</span>
                </summary>
                <div className="max-h-[300px] overflow-y-auto custom-scrollbar border-t border-slate-100">
                  <table className="w-full text-left text-base">
                    <thead className="bg-slate-50 text-slate-400 uppercase font-bold tracking-widest sticky top-0">
                      <tr>
                        <th className="p-3">#</th>
                        <th className="p-3">Producto</th>
                        <th className="p-3 text-right">Incidencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {[...filteredMedicineStats.internalMedicines].reverse().slice(0, 50).map((item, idx) => (
                        <tr key={item.name} className="hover:bg-slate-100 transition-colors cursor-pointer" onClick={() => setSelectedMedicationForModal({name: item.name, isExternal: false})}>
                          <td className="p-3 text-sm text-slate-400 font-mono">{filteredMedicineStats.internalMedicines.length - idx}</td>
                          <td className="p-3 text-base font-semibold text-slate-700">{item.name}</td>
                          <td className="p-3 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-sm">{item.count} veces</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>

            <div className="flex flex-col gap-4">
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden border-2 border-rose-100">
                <div className="p-4 border-b bg-rose-50 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-rose-900 uppercase tracking-widest">{periodLabel}</p>
                    <p className="text-base font-bold uppercase tracking-widest text-rose-700 mt-1">Top Productos Externos Más Recetados</p>
                    <p className="text-sm text-rose-500 font-normal mt-1">Productos externos sugeridos con mayor número de prescripciones en el periodo.</p>
                  </div>
                  <button onClick={handleExportTopExternal} className="px-4 py-2 text-base font-bold rounded-xl bg-rose-600 text-white flex items-center gap-2 hover:bg-rose-700 transition flex-shrink-0">
                    <Download className="w-4 h-4" /> Descargar Excel
                  </button>
                </div>
                <div className="max-h-[500px] overflow-y-auto custom-scrollbar">
                  <table className="w-full text-left text-base">
                    <thead className="bg-slate-100 text-slate-500 uppercase font-bold tracking-widest sticky top-0">
                      <tr>
                        <th className="p-3">#</th>
                        <th className="p-3">Producto</th>
                        <th className="p-3 text-right">Incidencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMedicineStats.externalMedicines.slice(0, 50).map((item, idx) => (
                        <tr key={item.name} className="hover:bg-rose-100 transition-colors cursor-pointer" onClick={() => setSelectedMedicationForModal({name: item.name, isExternal: true})}>
                          <td className="p-3 text-sm text-slate-400 font-mono">{idx + 1}</td>
                          <td className="p-3 text-base font-semibold text-slate-700">{item.name}</td>
                          <td className="p-3 text-right">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-sm">{item.count} veces</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <details className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <summary className="p-3 cursor-pointer bg-slate-50 text-base font-bold text-slate-600 hover:bg-slate-100 transition-colors flex items-center justify-between outline-none">
                  <div>
                    <span className="block text-base">Productos Externos Menos Recetados</span>
                    <span className="block text-sm text-slate-400 font-normal mt-0.5">Productos externos con la menor cantidad de prescripciones.</span>
                  </div>
                  <span className="text-sm font-normal text-slate-400 group-open:hidden whitespace-nowrap ml-2">(Click para desplegar)</span>
                </summary>
                <div className="max-h-[300px] overflow-y-auto custom-scrollbar border-t border-slate-100">
                  <table className="w-full text-left text-base">
                    <thead className="bg-slate-50 text-slate-400 uppercase font-bold tracking-widest sticky top-0">
                      <tr>
                        <th className="p-3">#</th>
                        <th className="p-3">Producto</th>
                        <th className="p-3 text-right">Incidencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {[...filteredMedicineStats.externalMedicines].reverse().slice(0, 50).map((item, idx) => (
                        <tr key={item.name} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3 text-sm text-slate-400 font-mono">{filteredMedicineStats.externalMedicines.length - idx}</td>
                          <td className="p-3 text-base font-semibold text-slate-700">{item.name}</td>
                          <td className="p-3 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-sm">{item.count} veces</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          </div>


          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b bg-slate-50/60 flex flex-col justify-center min-h-[70px]">
                <p className="text-sm font-bold text-slate-900 uppercase tracking-widest">{periodLabel}</p>
                <p className="text-base font-bold uppercase tracking-widest text-slate-500 mt-1">Top Moléculas</p>
                <p className="text-sm text-slate-400 font-normal mt-1 leading-tight">Principios activos o componentes principales más frecuentes en las recetas.</p>
              </div>
              <div className="p-5 space-y-1 flex-1 overflow-y-auto">
                {filteredMedicineStats.molecules.slice(0, 8).map(item => (
                  <div 
                    key={item.name} 
                    onClick={() => setSelectedMoleculeForModal(item.name)}
                    className="flex items-center justify-between text-base cursor-pointer hover:bg-indigo-50/60 rounded-lg px-2 py-1.5 -mx-2 transition-all group"
                  >
                    <span className="text-slate-700 font-medium group-hover:text-indigo-700 transition-colors">{item.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">{item.count}</span>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b bg-slate-50/60 flex flex-col justify-center min-h-[70px]">
                <p className="text-sm font-bold text-slate-900 uppercase tracking-widest">{periodLabel}</p>
                <p className="text-base font-bold uppercase tracking-widest text-slate-500 mt-1">Top Médicos</p>
                <p className="text-sm text-slate-400 font-normal mt-1 leading-tight">Médicos que han prescrito la mayor cantidad total de medicamentos (internos y externos) en el periodo.</p>
              </div>
              <div className="p-5 space-y-3 flex-1 overflow-y-auto">
                {filteredMedicineStats.doctors.slice(0, 8).map(item => (
                  <div key={item.name} className="flex items-center justify-between text-base">
                    <span className="text-slate-600">{item.name}</span>
                    <span className="font-bold text-slate-800">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ===== MOLECULE OVERLAP REPORT: EXTERNOS CUYA MOLÉCULA TENEMOS INTERNAMENTE ===== */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b bg-gradient-to-r from-indigo-50/80 to-violet-50/60 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-indigo-500" /> Cobertura de Moléculas: Externos vs Internos
                </h3>
                <p className="text-sm text-slate-400 mt-0.5">Medicamentos externos cuya molécula (ingrediente activo) ya tenemos en inventario</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm font-bold text-indigo-700 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5" />
                  {moleculeOverlap.uniqueMoleculesCount} moléculas
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm font-bold text-rose-700 flex items-center gap-1.5">
                  <Pill className="w-3.5 h-3.5" />
                  {moleculeOverlap.totalExternalMedsWithInternalMolecule} externos
                </span>
              </div>
            </div>
            <div className="p-5">
              {moleculeOverlap.overlaps.length === 0 ? (
                <div className="text-center py-10">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                  <p className="text-base font-bold text-slate-700">No hay coincidencias</p>
                  <p className="text-sm text-slate-400 mt-1">
                    No se encontraron medicamentos externos cuya molécula esté en inventario
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500 uppercase font-bold tracking-widest border-b border-slate-200">
                      <tr>
                        <th className="p-3">Molécula (Interna)</th>
                        <th className="p-3">Medicamento Externo</th>
                        <th className="p-3">Coincidencia Interna</th>
                        <th className="p-3 text-right">Stock</th>
                        <th className="p-3 text-right">Precio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {moleculeOverlap.overlaps.map((overlap, idx) => (
                        <tr key={`${overlap.molecule}-${overlap.externalMedicine.id}-${idx}`} className="hover:bg-indigo-50/40 transition-colors">
                          <td className="p-3">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <FlaskConical className="w-3 h-3" /> {overlap.molecule}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className="font-bold text-slate-800">{overlap.externalMedicine.name}</span>
                            {overlap.externalMedicine.brandName && overlap.externalMedicine.brandName !== overlap.externalMedicine.name && (
                              <span className="block text-xs text-slate-400 mt-0.5">{overlap.externalMedicine.brandName}</span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap gap-1">
                              {overlap.internalMatches.map(internal => (
                                <span
                                  key={internal.id}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                >
                                  <Check className="w-3 h-3" /> {internal.name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="p-3 text-right">
                            <span className={`font-bold ${overlap.internalMatches.reduce((s, m) => s + (m.stock || 0), 0) > 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                              {overlap.internalMatches.reduce((s, m) => s + (m.stock || 0), 0)}
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            <span className="text-slate-700 font-medium">
                              Q{overlap.internalMatches[0]?.price?.toFixed(2) || '0.00'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'doctors' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-blue-500" /> Analítica por Médico</h3>
              <p className="text-base text-slate-500">Consultas, tiempo promedio y medicamentos</p>
            </div>
            <div className="flex items-center gap-3">
              <select value={selectedDoctorId} onChange={e => setSelectedDoctorId(e.target.value)} className="text-sm font-bold px-3 py-2 rounded-xl border border-slate-200 bg-white">
                {doctors.map(d => (
                  <option key={d.uid} value={d.uid}>{d.name}</option>
                ))}
              </select>
              <button onClick={handleExportDoctor} className="px-4 py-2 text-base font-bold rounded-xl bg-slate-900 text-white flex items-center gap-2">
                <Download className="w-4 h-4" /> Exportar Excel
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Total Consultas</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(doctorStats.totalConsultations)}</h3>
              <p className="text-sm text-slate-400 mt-2">Nuevas: {doctorStats.newConsultations} | Re: {doctorStats.reConsultations}{doctorStats.abandonedCount > 0 ? ` | Sin cerrar: ${doctorStats.abandonedCount}` : ''}</p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Promedio Semanal</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{doctorStats.avgWeeklyHours.toFixed(1)}h</h3>
              <p className="text-sm text-slate-400 mt-2">Horas contabilizadas promedio</p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Horas Contabilizadas / Contratadas</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{doctorStats.attendedHours.toFixed(1)}h <span className="text-xl text-slate-400">/ {doctorStats.contractedHours.toFixed(1)}h</span></h3>
              <div className="mt-2">
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${doctorStats.utilizationPct >= 80 ? 'bg-emerald-500' : doctorStats.utilizationPct >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                    style={{ width: `${doctorStats.utilizationPct}%` }}
                  />
                </div>
                <p className={`text-sm mt-1 font-bold ${doctorStats.utilizationPct >= 80 ? 'text-emerald-600' : doctorStats.utilizationPct >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
                  {doctorStats.utilizationPct.toFixed(0)}% de capacidad utilizada
                </p>
              </div>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">Semanas Activas</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{doctorStats.activeWeeks}</h3>
              <p className="text-sm text-slate-400 mt-2">En el periodo seleccionado</p>
            </div>
          </div>

          {doctorStats.abandonedCount > 3 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-800">Consultas cerradas automáticamente</p>
                <p className="text-sm text-amber-600 mt-0.5">Este doctor tiene {doctorStats.abandonedCount} consultas que excedieron 24h sin finalizar. Estas no contabilizan como horas trabajadas.</p>
              </div>
            </div>
          )}

          {/* CONTROL DE TIEMPO: Normal, Extra, Total */}
          <div>
            <h4 className="text-lg font-bold text-slate-800 mb-1">Control de Tiempo</h4>
            <p className="text-sm text-slate-400 mb-4">Tiempo registrado por recepción (ingreso → salida del paciente) en consultas finalizadas.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-5">
                <p className="text-xs font-bold text-emerald-600 uppercase tracking-widest">Tiempo Normal</p>
                <h3 className="text-3xl font-bold text-emerald-700 mt-1">
                  {Math.floor(doctorStats.totalNormalMinutes / 60)}h {Math.round(doctorStats.totalNormalMinutes % 60)}min
                </h3>
                <p className="text-xs text-emerald-500 mt-1">Dentro de la duración estimada</p>
              </div>
              <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-5">
                <p className="text-xs font-bold text-red-600 uppercase tracking-widest">Tiempo Extra</p>
                <h3 className="text-3xl font-bold text-red-700 mt-1">
                  {Math.floor(doctorStats.totalExtraMinutes / 60)}h {Math.round(doctorStats.totalExtraMinutes % 60)}min
                </h3>
                <p className="text-xs text-red-500 mt-1">
                  {doctorStats.includedExtraMinutes > 0
                    ? `${Math.round(doctorStats.includedExtraMinutes)} min incluidos como trabajados`
                    : 'Excedió la duración estimada'}
                </p>
              </div>
              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-5">
                <p className="text-xs font-bold text-slate-600 uppercase tracking-widest">Tiempo Total</p>
                <h3 className="text-3xl font-bold text-slate-800 mt-1">
                  {Math.floor(doctorStats.totalElapsedMinutes / 60)}h {Math.round(doctorStats.totalElapsedMinutes % 60)}min
                </h3>
                <p className="text-xs text-slate-500 mt-1">{doctorStats.checkedInCount} consultas con tiempo registrado</p>
              </div>
            </div>
            {(() => {
              const extraDetails = doctorStats.timeControlDetails.filter(detail =>
                detail.extraMinutes > 0 && detail.timeCounted && !!detail.appointmentId
              );
              if (extraDetails.length === 0) return null;
              const allExtraCounted = extraDetails.every(detail => detail.extraCounted);
              return (
                <div className="mt-3 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-semibold text-red-700">
                    Tiempo extra detectado: {Math.round(doctorStats.totalExtraMinutes)} min. Puedes incluirlo como tiempo trabajado.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const nextCounted = !allExtraCounted;
                      const adminName = auth.currentUser?.displayName || auth.currentUser?.uid || 'admin';
                      try {
                        await Promise.all(extraDetails.map(detail =>
                          appointmentService.setExtraTimeCounted(detail.appointmentId, nextCounted, adminName)
                        ));
                        setAllAppointments(prev => prev.map(appointment => {
                          if (!extraDetails.some(detail => detail.appointmentId === appointment.id)) return appointment;
                          return {
                            ...appointment,
                            extraTimeCounted: nextCounted,
                            extraTimeDecidedBy: adminName,
                            extraTimeDecidedAt: Date.now(),
                          } as any;
                        }));
                        toast.success(nextCounted ? 'Horas extra incluidas como trabajadas' : 'Horas extra removidas de horas trabajadas');
                      } catch (e) {
                        console.error('Error updating extra time:', e);
                        toast.error('No se pudo actualizar el tiempo extra');
                      }
                    }}
                    className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                      allExtraCounted
                        ? 'border border-red-300 bg-white text-red-700 hover:bg-red-100'
                        : 'bg-red-600 text-white hover:bg-red-700'
                    }`}
                  >
                    {allExtraCounted ? 'Quitar extra de horas trabajadas' : 'Incluir extra como trabajado'}
                  </button>
                </div>
              );
            })()}
            {doctorStats.checkedInCount === 0 && (
              <div className="mt-3 bg-blue-50 border border-blue-200 rounded-xl p-3">
                <p className="text-xs text-blue-700">
                  <strong>Sin datos de tiempo.</strong> El tiempo se registra cuando recepción marca "Paciente Ingresó" y el doctor finaliza la consulta.
                </p>
              </div>
            )}
          </div>

          {/* Detalles de tiempo por consulta */}
          {doctorStats.timeControlDetails.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-slate-50">
                <h4 className="text-sm font-bold text-slate-700 uppercase tracking-widest">Detalles de Tiempo por Consulta</h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50">
                    <tr className="text-left text-slate-500 text-xs uppercase tracking-widest">
                      <th className="p-3 font-bold">Paciente</th>
                      <th className="p-3 font-bold text-center">Ingresó</th>
                      <th className="p-3 font-bold text-center">Salió</th>
                      <th className="p-3 font-bold text-center">Tiempo</th>
                      <th className="p-3 font-bold text-center">Extra</th>
                      <th className="p-3 font-bold text-center">Contabilizar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doctorStats.timeControlDetails.map((detail, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-3 font-semibold text-slate-800">{detail.patientName}</td>
                        <td className="p-3 text-center text-xs">
                          {detail.checkedInAt ? (
                            <div>
                              <div>{new Date(detail.checkedInAt).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}</div>
                              <div className="text-slate-400">por: {detail.checkedInBy || 'N/A'}</div>
                            </div>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="p-3 text-center text-xs">
                          {detail.checkedOutAt ? (
                            <div>
                              <div>{new Date(detail.checkedOutAt).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}</div>
                              <div className={detail.autoCheckedOut ? 'text-amber-600 font-bold' : 'text-slate-400'}>
                                {detail.autoCheckedOut ? '⚠ Auto-cerrado' : `por: ${detail.checkedOutBy || 'N/A'}`}
                              </div>
                            </div>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="p-3 text-center font-bold text-slate-700">
                          {detail.elapsed !== null ? `${Math.floor(detail.elapsed / 60)}h ${Math.round(detail.elapsed % 60)}min` : '—'}
                        </td>
                        <td className="p-3 text-center">
                          {detail.extraMinutes > 0 && detail.timeCounted && detail.appointmentId ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const nextCounted = !detail.extraCounted;
                                const adminName = auth.currentUser?.displayName || auth.currentUser?.uid || 'admin';
                                try {
                                  await appointmentService.setExtraTimeCounted(detail.appointmentId, nextCounted, adminName);
                                  setAllAppointments(prev => prev.map(appointment => appointment.id === detail.appointmentId ? {
                                    ...appointment,
                                    extraTimeCounted: nextCounted,
                                    extraTimeDecidedBy: adminName,
                                    extraTimeDecidedAt: Date.now(),
                                  } as any : appointment));
                                  toast.success(nextCounted ? 'Extra incluido como trabajado' : 'Extra removido de horas trabajadas');
                                } catch (e) {
                                  console.error('Error updating extra time:', e);
                                  toast.error('No se pudo actualizar el tiempo extra');
                                }
                              }}
                              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                                detail.extraCounted
                                  ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                  : 'border border-amber-300 bg-white text-slate-600 hover:bg-amber-50'
                              }`}
                            >
                              {detail.extraCounted ? `✓ +${Math.round(detail.extraMinutes)} min` : `+ ${Math.round(detail.extraMinutes)} min`}
                            </button>
                          ) : <span className="text-xs text-slate-400">—</span>}
                        </td>
                        <td className="p-3 text-center">
                          {detail.autoCheckedOut ? (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!detail.appointmentId) return;
                                const newCounted = !detail.timeCounted;
                                try {
                                  const adminName = auth.currentUser?.displayName || auth.currentUser?.uid || 'admin';
                                  await appointmentService.setTimeCounted(detail.appointmentId, newCounted, adminName);
                                  setAllAppointments(prev => prev.map(a => a.id === detail.appointmentId ? {
                                    ...a,
                                    timeCounted: newCounted,
                                    countTimeDecision: newCounted ? 'manual_yes' : 'manual_no',
                                    countTimeDecidedBy: adminName,
                                    countTimeDecidedAt: Date.now(),
                                  } as any : a));
                                  toast.success(newCounted ? 'Tiempo marcado como contabilizable' : 'Tiempo marcado como NO contabilizable');
                                } catch (e) {
                                  console.error('Error updating time counted:', e);
                                  toast.error('No se pudo actualizar la contabilización');
                                }
                              }}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${detail.timeCounted ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                            >
                              {detail.timeCounted ? '✓ Contabilizar' : '✗ No contabilizar'}
                            </button>
                          ) : (
                            <span className="text-xs text-emerald-600 font-bold">✓ Manual</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Consultas sin registro de ingreso */}
          {doctorStats.noCheckInList.length > 0 && (
            <div className="bg-white rounded-3xl border border-amber-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-amber-50">
                <h4 className="text-sm font-bold text-amber-800 uppercase tracking-widest flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> Consultas sin registro de ingreso ({doctorStats.noCheckInList.length})
                </h4>
                <p className="text-xs text-amber-700 mt-1">Citas donde recepción no marcó "Paciente Ingresó". No tienen tiempo registrado.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-amber-50">
                    <tr className="text-left text-amber-800 text-xs uppercase tracking-widest">
                      <th className="p-3 font-bold">Paciente</th>
                      <th className="p-3 font-bold text-center">Fecha</th>
                      <th className="p-3 font-bold text-center">Estado</th>
                      <th className="p-3 font-bold text-center">Doctor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {doctorStats.noCheckInList.map((item, idx) => (
                      <tr key={idx} className="hover:bg-amber-50/50">
                        <td className="p-3 font-semibold text-slate-800">{item.patientName}</td>
                        <td className="p-3 text-center text-slate-600">{item.date}</td>
                        <td className="p-3 text-center">
                          <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded-full text-xs font-bold">{item.status}</span>
                        </td>
                        <td className="p-3 text-center text-slate-600">{item.doctorName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
            <p className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-3">Desglose de Recetas</p>
            <div className="flex items-center gap-6">
              <div className="flex-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-base font-bold text-slate-700">{formatNumber(doctorStats.totalPrescriptionCount)} recetas totales</span>
                  <div className="flex items-center gap-3 text-sm font-bold">
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-violet-500" /> Inventario</span>
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-400" /> Externos</span>
                  </div>
                </div>
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
                  {doctorStats.totalPrescriptionCount > 0 ? (
                    <>
                      <div className="h-full bg-violet-500 transition-all" style={{ width: `${doctorStats.inventoryPct}%` }} />
                      <div className="h-full bg-rose-400 transition-all" style={{ width: `${doctorStats.externalPct}%` }} />
                    </>
                  ) : (
                    <div className="h-full bg-slate-200 w-full" />
                  )}
                </div>
                <div className="flex items-center justify-between mt-2 text-sm">
                  <span className="text-violet-700 font-bold">Inventario: {doctorStats.internalCount} ({doctorStats.inventoryPct.toFixed(0)}%)</span>
                  <span className="text-rose-600 font-bold">Externos: {doctorStats.externalCount} ({doctorStats.externalPct.toFixed(0)}%)</span>
                </div>
              </div>
              {doctorStats.internalCount > 0 && doctorStats.externalCount > 0 && (
                <span className="px-3 py-1.5 bg-amber-50 text-amber-700 text-sm font-bold rounded-full border border-amber-200 whitespace-nowrap">Recetas mixtas</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-emerald-50 text-sm font-bold uppercase tracking-widest text-emerald-700">Top Medicamentos</div>
              <div className="p-5 space-y-3">
                {doctorStats.topMeds.length === 0 ? (
                  <p className="text-base text-slate-400">Sin recetas en el periodo</p>
                ) : doctorStats.topMeds.map(item => (
                  <div key={item.name} className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 truncate mr-2">{item.name}</span>
                    <span className="font-bold text-slate-800">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b bg-rose-50 text-sm font-bold uppercase tracking-widest text-rose-700">Menos Recetados</div>
              <div className="p-5 space-y-3">
                {doctorStats.leastMeds.length === 0 ? (
                  <p className="text-base text-slate-400">Sin recetas en el periodo</p>
                ) : doctorStats.leastMeds.map(item => (
                  <div key={item.name} className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 truncate mr-2">{item.name}</span>
                    <span className="font-bold text-slate-800">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden h-fit">
              <div className="p-4 border-b bg-slate-50 text-sm font-bold uppercase tracking-widest text-slate-500">Desglose por Semana</div>
              <div className="max-h-[500px] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left text-base">
                  <thead className="bg-slate-100 text-slate-500 uppercase font-bold tracking-widest sticky top-0">
                    <tr>
                      <th className="p-4">Semana</th>
                      <th className="p-4">Citas</th>
                      <th className="p-4">Contabilizadas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doctorStats.weeklyStats.length === 0 ? (
                      <tr><td colSpan={3} className="p-8 text-center text-slate-400">Sin actividad</td></tr>
                    ) : doctorStats.weeklyStats.map(item => (
                      <tr
                        key={item.week}
                        onClick={() => setSelectedDoctorWeek(item.week)}
                        className={`text-slate-600 cursor-pointer hover:bg-slate-50 transition-colors ${selectedDoctorWeek === item.week ? 'bg-brand-50' : ''}`}
                      >
                        <td className="p-4 text-base font-semibold text-slate-800">{item.week}</td>
                        <td className="p-4">{item.entries.length}</td>
                        <td className="p-4 font-mono">{(item.billableMinutes / 60).toFixed(1)}h</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-2 space-y-6">
              {selectedDoctorWeekData ? (
                <>
                  <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="p-4 border-b bg-slate-50 flex items-center justify-between">
                      <span className="text-sm font-bold uppercase tracking-widest text-slate-500">Detalle de Semana {selectedDoctorWeek}</span>
                      <span className="text-base font-bold text-brand-600">Total: {selectedDoctorWeekData.billableMinutes.toFixed(0)} min contabilizados</span>
                    </div>
                    <div className="p-6">
                      <div className="space-y-3">
                        {selectedDoctorWeekData.entries.map((entry, idx) => {
                          const cons = entry.consultation;
                          const consDate = new Date(cons.date);
                          return (
                            <div key={cons.id || idx} className={`flex items-center justify-between p-3 rounded-xl border ${entry.isAbandoned ? 'bg-slate-50 border-slate-200' : entry.isOverTime ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'}`}>
                              <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${entry.isAbandoned ? 'bg-slate-200 text-slate-500' : entry.isOverTime ? 'bg-amber-200 text-amber-700' : 'bg-emerald-200 text-emerald-700'}`}>
                                  {consDate.toLocaleDateString('es-GT', { weekday: 'short' })}
                                </div>
                                <div>
                                  <p className="text-base font-bold text-slate-800">{cons.patientName}</p>
                                  <p className="text-sm text-slate-400">{consDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {cons.consultationType}</p>
                                </div>
                              </div>
                              <div className="text-right">
                                {entry.isAbandoned ? (
                                  <span className="text-sm font-bold text-slate-400 italic">Cerrada automáticamente</span>
                                ) : entry.isAtypical ? (
                                  <div>
                                    <span className="text-sm font-bold text-amber-600">{entry.realMinutes?.toFixed(0)} min (atípico)</span>
                                    <span className="text-xs text-slate-400 ml-1">/ {entry.estimatedMinutes} min estimado</span>
                                  </div>
                                ) : entry.isOverTime ? (
                                  <div>
                                    <span className="text-sm font-bold text-amber-600">{entry.realMinutes?.toFixed(0)} min real</span>
                                    <span className="text-xs text-slate-400 ml-1">/ {entry.estimatedMinutes} min estimado</span>
                                    <p className="text-xs text-amber-500">Contabilizado: {entry.billableMinutes.toFixed(0)} min</p>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="text-sm font-bold text-emerald-600">{entry.realMinutes?.toFixed(0)} min real</span>
                                    <span className="text-xs text-slate-400 ml-1">/ {entry.estimatedMinutes} min estimado</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="h-full flex flex-col items-center justify-center bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200 p-20 text-center">
                  <Clock className="w-12 h-12 text-slate-300 mb-4" />
                  <p className="text-slate-500 font-bold">Selecciona una semana para ver el detalle de horas y citas por día</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'pharmacy' && (
        <div className="space-y-6">
          <div className="space-y-4">
            <div className="min-w-0">
              <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><Pill className="w-5 h-5 text-emerald-500" /> Reporte Farmacia</h3>
              <p className="text-base text-slate-500">¿Cuántas recetas se pueden surtir al 100% con el inventario actual?</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <select
                value={pharmacyGroupFilter}
                onChange={e => {
                  setPharmacyGroupFilter(e.target.value as 'all' | 'target' | 'general');
                  setPharmacySpecialtyFilter('all');
                }}
                aria-label="Filtrar farmacia por grupo de especialidades"
                className="min-w-0 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-700 outline-none"
              >
                <option value="all">Todos los grupos ({formatNumber(specialtyReports.all.total)})</option>
                <option value="target">Especialidades objetivo ({formatNumber(specialtyReports.target.total)})</option>
                <option value="general">Neurología general ({formatNumber(specialtyReports.general.total)})</option>
              </select>
              <select
                value={pharmacySpecialtyFilter}
                onChange={e => setPharmacySpecialtyFilter(e.target.value)}
                aria-label="Filtrar farmacia por especialidad"
                className="min-w-0 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-700 outline-none"
              >
                <option value="all">Todas las especialidades</option>
                {availablePharmacySpecialties.map(item => (
                  <option key={item.name} value={item.name}>{item.name} ({item.count})</option>
                ))}
              </select>
            </div>
          </div>

          {/* KPI PRINCIPAL: % Recetas Surtibles con código de colores */}
          {(() => {
            const surtiblesPct = pharmacyFillRate.totalRecipes > 0 ? (pharmacyFillRate.buckets['100%'] / pharmacyFillRate.totalRecipes) * 100 : null;
            const fillPct = pharmacyFillRate.averageRate * 100;
            return (
              <div className={`rounded-3xl border-2 p-6 shadow-sm ${reportToneClasses(rateTone(surtiblesPct, 80, 50)).bg}`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className={`text-sm font-bold uppercase tracking-widest ${reportToneClasses(rateTone(surtiblesPct, 80, 50)).label}`}>% de Recetas Surtibles</p>
                    <h3 className={`text-5xl font-bold mt-2 ${reportToneClasses(rateTone(surtiblesPct, 80, 50)).value}`}>
                      {surtiblesPct === null ? '—' : `${surtiblesPct.toFixed(1)}%`}
                    </h3>
                    <p className="text-sm text-slate-700 mt-1 font-bold">
                      {pharmacyFillRate.buckets['100%']} de {pharmacyFillRate.totalRecipes} recetas surtibles al 100%
                    </p>
                    <p className="mt-1 text-xs text-slate-600">Los medicamentos externos cuentan como no surtibles.</p>
                  </div>
                  <div className="flex flex-col items-start sm:items-end gap-1">
                    <p className="text-xs font-bold text-slate-500 uppercase">Fill rate promedio por receta</p>
                    <p className={`text-2xl font-bold ${reportToneClasses(rateTone(fillPct, 80, 50)).value}`}>{fillPct.toFixed(1)}%</p>
                    <p className="text-xs text-slate-500">🟢 ≥80% · 🟡 50-79% · 🔴 &lt;50%</p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* % Pacientes con receta — Nueva vs Reconsulta con colores */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {([
              { title: 'Pacientes con receta · Primera consulta', data: prescriptionCoverageByType.new },
              { title: 'Pacientes con receta · Reconsulta', data: prescriptionCoverageByType.revisit },
            ]).map(item => {
              const tone = reportToneClasses(item.data.total ? rateTone(item.data.rate, 80, 50) : 'neutral');
              return (
                <div key={item.title} className={`rounded-2xl border-2 p-5 ${tone.bg}`}>
                  <p className={`text-sm font-bold uppercase tracking-wide ${tone.label}`}>{item.title}</p>
                  <div className="mt-2 flex items-end justify-between gap-3">
                    <p className={`text-3xl font-bold ${tone.value}`}>{item.data.total ? `${item.data.rate.toFixed(1)}%` : '—'}</p>
                    <p className="text-sm text-slate-600">{item.data.withPrescription} de {item.data.total} consultas cerradas</p>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">🟢 ≥80% · 🟡 50-79% · 🔴 &lt;50%</p>
                </div>
              );
            })}
          </div>

          {/* KPIs secundarios */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-base font-bold text-slate-400 uppercase tracking-widest">Medicamentos Únicos</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(pharmacyFillRate.uniqueMedicinesPrescribed)}</h3>
              <p className="text-sm text-slate-400 mt-1">Distintos recetados en el período</p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-base font-bold text-slate-400 uppercase tracking-widest">Recetas Totales</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(pharmacyFillRate.totalRecipes)}</h3>
              <p className="text-sm text-slate-400 mt-1">Consultas cerradas con prescripción</p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
              <p className="text-base font-bold text-slate-400 uppercase tracking-widest">Items Recetados</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">{formatNumber(pharmacyFillRate.totalItemsPrescribed)}</h3>
              <p className="text-sm text-slate-400 mt-1">Suma total de unidades recetadas</p>
            </div>
          </div>

          <section className="bg-white rounded-3xl border border-amber-200 shadow-sm overflow-hidden" aria-label="Medicamentos faltantes para completar recetas en farmacia">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-amber-200 bg-amber-50 p-5">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  Medicamentos que faltaron para completar recetas
                </h3>
                <p className="mt-1 text-sm text-amber-700">
                  Items recetados sin stock suficiente o marcados como externos, según los filtros de Farmacia.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPharmacyMissingMedicines(value => !value)}
                aria-expanded={showPharmacyMissingMedicines}
                aria-controls="pharmacy-missing-medicines-panel"
                aria-label={showPharmacyMissingMedicines ? 'Ocultar medicamentos faltantes' : 'Mostrar medicamentos faltantes'}
                className="rounded-lg border border-amber-200 bg-white p-2 text-amber-700 hover:bg-amber-100"
              >
                <ChevronDown className={`h-5 w-5 transition-transform ${showPharmacyMissingMedicines ? 'rotate-180' : ''}`} />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 px-5 py-3 text-sm">
              <span className="font-semibold text-slate-600">
                Mostrando: {pharmacyGroupFilter === 'all' ? 'Todos los grupos' : pharmacyGroupFilter === 'target' ? 'Especialidades objetivo' : 'Neurología general'}
                {' · '}
                {pharmacySpecialtyFilter === 'all' ? 'Todas las especialidades' : pharmacySpecialtyFilter}
              </span>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                {pharmacyFillRate.missingMedicines.length} {pharmacyFillRate.missingMedicines.length === 1 ? 'medicamento' : 'medicamentos'}
              </span>
            </div>
            {showPharmacyMissingMedicines && (
              <div id="pharmacy-missing-medicines-panel">
                {inventoryLoadStatus !== 'loaded' ? (
                  <div className="p-8 text-center text-sm font-semibold text-amber-800">
                    {inventoryLoadStatus === 'loading' ? 'Cargando inventario para calcular faltantes…' : 'No se pudo cargar el inventario.'}
                  </div>
                ) : pharmacyFillRate.missingMedicines.length === 0 ? (
                  <div className="p-8 text-center">
                    <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                    <p className="text-emerald-600 font-bold text-lg">Todos los medicamentos recetados tienen stock suficiente</p>
                    <p className="text-sm text-slate-500 mt-1">No hay faltantes para los filtros seleccionados en el período.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-amber-50">
                        <tr className="text-left text-amber-800 text-xs uppercase tracking-widest">
                          <th className="p-3 font-bold">Medicamento</th>
                          <th className="p-3 font-bold text-center">Veces recetado</th>
                          {showPharmacyMissingStockColumn && <th className="p-3 font-bold text-center">Stock actual</th>}
                          <th className="p-3 font-bold text-center">Motivo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {pharmacyFillRate.missingMedicines.map((med, idx) => (
                          <tr key={`${med.name}-${idx}`} className="hover:bg-amber-50/50">
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                {med.isExternal && <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-[10px] font-bold rounded-full uppercase">Externo</span>}
                                <span className="font-semibold text-slate-800">{med.name}</span>
                              </div>
                            </td>
                            <td className="p-3 text-center font-bold text-slate-700">{med.timesPrescribed}</td>
                            {showPharmacyMissingStockColumn && (
                              <td className="p-3 text-center">
                                {!med.isExternal && (
                                  <span className={`font-bold ${med.currentStock <= 0 ? 'text-red-600' : 'text-amber-600'}`}>
                                    {med.currentStock}
                                  </span>
                                )}
                              </td>
                            )}
                            <td className="p-3 text-center">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                                med.reason === 'externo' ? 'bg-amber-100 text-amber-800' :
                                med.reason === 'sin_stock' ? 'bg-red-100 text-red-800' :
                                'bg-orange-100 text-orange-800'
                              }`}>
                                {med.reason === 'externo' ? 'Externo — comprar fuera' :
                                 med.reason === 'sin_stock' ? 'Sin stock' : 'Stock insuficiente'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Tendencia semanal de fill rate */}
          {weeklyFillRate.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-200 bg-slate-50">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                      <Activity className="w-5 h-5 text-brand-600" />
                      Tendencia Semanal — % Recetas Completas
                    </h3>
                    <p className="text-sm text-slate-500 mt-1">
                      Evolución semana a semana del porcentaje de recetas 100% surtibles
                    </p>
                  </div>
                  {weeklyFillRate.length >= 2 && (
                    <div className={`px-3 py-1.5 rounded-full text-sm font-bold flex items-center gap-1 ${
                      weeklyFillRate[weeklyFillRate.length - 1].completeRate >= weeklyFillRate[weeklyFillRate.length - 2].completeRate
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}>
                      {weeklyFillRate[weeklyFillRate.length - 1].completeRate >= weeklyFillRate[weeklyFillRate.length - 2].completeRate ? '▲' : '▼'}
                      {((weeklyFillRate[weeklyFillRate.length - 1].completeRate - weeklyFillRate[weeklyFillRate.length - 2].completeRate) * 100).toFixed(1)}%
                    </div>
                  )}
                </div>
              </div>
              <div className="p-5">
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={weeklyFillRate.map(w => ({
                    ...w,
                    completePct: Math.round(w.completeRate * 100),
                  }))} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="weekLabel" tick={{ fontSize: 13, fill: '#334155', fontWeight: 600 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 13, fill: '#334155', fontWeight: 600 }}
                      label={{ value: '% Recetas surtidas', angle: -90, position: 'insideLeft', style: { fontSize: 13, fill: '#334155', fontWeight: 600 } }} />
                    <Tooltip
                      contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', fontSize: 14 }}
                      formatter={(value: number) => [`${value}%`, 'Recetas surtidas']}
                      labelFormatter={(label: string) => `Semana: ${label}`}
                    />
                    <Bar dataKey="completePct" radius={[6, 6, 0, 0]} name="completePct">
                      {weeklyFillRate.map((w, idx) => {
                        const pct = w.completeRate * 100;
                        const color = pct >= 80 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';
                        return <Cell key={idx} fill={color} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <div className="flex items-center justify-center gap-6 mt-4 text-sm font-semibold">
                  <span className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-emerald-500 inline-block"></span> Bien (80%+)</span>
                  <span className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-amber-500 inline-block"></span> Regular (50-79%)</span>
                  <span className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-red-500 inline-block"></span> Bajo (menos de 50%)</span>
                </div>
              </div>

              {/* Tabla resumen semanal */}
              <div className="border-t border-slate-200">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50">
                      <tr className="text-left text-slate-500 text-xs uppercase tracking-widest">
                        <th className="p-3 font-bold">Semana</th>
                        <th className="p-3 font-bold text-center">Recetas</th>
                        <th className="p-3 font-bold text-center">Completas</th>
                        <th className="p-3 font-bold text-center">% Completas</th>
                        <th className="p-3 font-bold text-center">Fill Rate Prom.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {weeklyFillRate.map((w, idx) => {
                        return (
                          <tr key={w.weekKey} className="border-t border-slate-100 hover:bg-slate-50">
                            <td className="p-3 font-medium text-slate-700">{w.weekKey}</td>
                            <td className="p-3 text-center font-bold text-slate-800">{formatNumber(w.totalRecipes)}</td>
                            <td className="p-3 text-center font-bold text-emerald-700">{formatNumber(w.completeRecipes)}</td>
                            <td className="p-3 text-center">
                              <span className={`font-bold ${w.completeRate >= 0.8 ? 'text-emerald-700' : w.completeRate >= 0.5 ? 'text-amber-700' : 'text-rose-700'}`}>
                                {(w.completeRate * 100).toFixed(1)}%
                              </span>
                            </td>
                            <td className="p-3 text-center text-slate-600">{(w.averageRate * 100).toFixed(1)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Distribución de fill rate (5 buckets) */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-brand-600" />
                Distribución de recetas por capacidad de surtido
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                De cada 100 recetas, cuántas se pueden surtir al X% desde el inventario actual.
                {pharmacyFillRate.totalRecipes > 0 && (
                  <span className="ml-1 text-slate-700 font-bold">
                    Fill rate promedio por receta: {(pharmacyFillRate.averageRate * 100).toFixed(1)}%
                  </span>
                )}
              </p>
            </div>
            <div className="p-5 space-y-3">
              {([
                { bucket: '100%' as const, label: 'Surtibles al 100%', color: 'bg-emerald-500', textColor: 'text-emerald-700' },
                { bucket: '75-99%' as const, label: 'Surtibles al 75-99%', color: 'bg-amber-500', textColor: 'text-amber-800' },
                { bucket: '50-74%' as const, label: 'Surtibles al 50-74%', color: 'bg-amber-500', textColor: 'text-amber-700' },
                { bucket: '25-49%' as const, label: 'Surtibles al 25-49%', color: 'bg-red-500', textColor: 'text-red-800' },
                { bucket: '0-24%' as const, label: 'Surtibles al 0-24%', color: 'bg-red-500', textColor: 'text-red-800' },
              ]).map(({ bucket, label, color, textColor }) => {
                const count = pharmacyFillRate.buckets[bucket];
                const pct = pharmacyFillRate.totalRecipes > 0 ? (count / pharmacyFillRate.totalRecipes) * 100 : 0;
                return (
                  <div key={bucket} className="flex items-center gap-3">
                    <div className={`${color} w-2 h-12 rounded-full shrink-0`}></div>
                    <div className="w-32 shrink-0">
                      <p className={`text-sm font-bold ${textColor}`}>{label}</p>
                    </div>
                    <div className="flex-1 bg-slate-100 rounded-full h-6 relative overflow-hidden">
                      <div
                        className={`${color} h-full rounded-full transition-all`}
                        style={{ width: `${pct}%` }}
                      ></div>
                    </div>
                    <div className="w-32 text-right shrink-0">
                      <p className="text-base font-bold text-slate-800">{count} recetas</p>
                      <p className="text-xs text-slate-400">{pct.toFixed(1)}%</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Top medicamentos prescritos */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Pill className="w-5 h-5 text-brand-600" />
                Top 10 medicamentos más recetados
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Únicos en el período: <strong className="text-slate-800">{pharmacyFillRate.uniqueMedicinesPrescribed}</strong> · Internos: <strong className="text-emerald-700">{pharmacyFillRate.uniqueMedicinesInternal}</strong> · Externos: <strong className="text-amber-700">{pharmacyFillRate.uniqueMedicinesExternal}</strong>
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-base">
                <thead className="bg-slate-50">
                  <tr className="text-left text-slate-500 text-xs uppercase tracking-widest">
                    <th className="p-3 font-bold">Medicamento</th>
                    <th className="p-3 font-bold text-center"># Recetas</th>
                    <th className="p-3 font-bold text-center">Origen</th>
                    <th className="p-3 font-bold text-center">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {pharmacyFillRate.topPrescribed.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400 italic">
                        No hay recetas en el período
                      </td>
                    </tr>
                  ) : (
                    pharmacyFillRate.topPrescribed.map((med, idx) => (
                      <tr key={`${med.name}-${idx}`} className="border-t border-slate-100 hover:bg-slate-50">
                        <td className="p-3 font-medium text-slate-800">
                          <span className="text-slate-400 text-xs mr-2">#{idx + 1}</span>
                          {med.name}
                        </td>
                        <td className="p-3 text-center text-slate-800 font-bold">{med.count}</td>
                        <td className="p-3 text-center">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${med.isExternal ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {med.isExternal ? 'EXTERNO' : 'INTERNO'}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          {med.isExternal ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-bold">N/A</span>
                          ) : med.currentStock === 0 ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">AGOTADO</span>
                          ) : med.currentStock < 20 ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold">BAJO</span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">OK</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Sección original del Excel — deshabilitada temporalmente */}
          {false && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-amber-300 bg-amber-100 text-base font-bold uppercase tracking-widest text-amber-800 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" /> Revisar — Ventas de medicamentos externos o no catalogados
            </div>
            <div className="p-5">
              {pharmacyMatch.externalSalesDetected.length === 0 ? (
                <p className="text-base text-amber-800">Todas las ventas FAR corresponden a productos internos. No hay nada que revisar.</p>
              ) : (
                <>
                  <p className="text-sm text-amber-800 mb-3">
                    Se detectaron <strong>{pharmacyMatch.externalSalesDetected.length}</strong> ventas de productos que están marcados como externos o que no están en el catálogo.
                    Los directivos deben revisar si alguno debería reclasificarse como interno.
                  </p>
                  <div className="max-h-96 overflow-y-auto bg-white rounded-2xl border border-amber-200">
                    <table className="w-full text-base">
                      <thead className="bg-amber-50 sticky top-0">
                        <tr className="text-left text-amber-800">
                          <th className="p-3 font-bold">Fecha</th>
                          <th className="p-3 font-bold">Producto</th>
                          <th className="p-3 font-bold">Código</th>
                          <th className="p-3 font-bold">Paciente</th>
                          <th className="p-3 font-bold">Cant.</th>
                          <th className="p-3 font-bold">Motivo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pharmacyMatch.externalSalesDetected.map((flag, i) => (
                          <tr key={`${flag.patientName}-${flag.productName}-${flag.dateMs}-${i}`} className="border-t border-amber-100">
                            <td className="p-3 text-slate-600 whitespace-nowrap">{flag.dateMs ? formatDate(flag.dateMs) : '—'}</td>
                            <td className="p-3 text-slate-800 font-bold">{flag.productName}</td>
                            <td className="p-3 text-slate-500 font-mono text-sm">{flag.productCode}</td>
                            <td className="p-3 text-slate-600">{flag.patientName}</td>
                            <td className="p-3 text-slate-800 font-bold">{flag.soldQuantity}</td>
                            <td className="p-3">
                              <span className={`px-2 py-1 rounded-lg text-xs font-bold ${flag.reason === 'not-in-catalog' ? 'bg-rose-100 text-rose-700' : 'bg-amber-200 text-amber-800'}`}>
                                {flag.reason === 'not-in-catalog' ? 'NO EN CATÁLOGO' : 'MARCADO EXTERNO'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
          )}
        </div>
      )}

      {/* Modal: Diagnósticos detallados por doctor (clic en categoría) */}
      {diagnosisDetailModal.open && diagnosisDetailModal.category && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[80vh] overflow-hidden flex flex-col">
            <div className="p-6 border-b border-slate-200 flex justify-between items-center bg-gradient-to-r from-amber-50 to-white">
              <div>
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                  Diagnósticos de {diagnosisDetailModal.doctorName}
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Categoría asignada: <strong className="text-amber-700">
                    {diagnosisDetailModal.category.kind === 'predefined'
                      ? diagnosisDetailModal.category.category
                      : `Otro: ${diagnosisDetailModal.category.subtype}`}
                  </strong>
                </p>
              </div>
              <button
                onClick={() => setDiagnosisDetailModal({ open: false, doctorName: '', category: null })}
                className="px-3 py-1.5 text-sm font-bold rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {(() => {
                const targetCat = diagnosisDetailModal.category!;
                const docCons = consultations.filter(c => {
                  if (c.doctorName !== diagnosisDetailModal.doctorName) return false;
                  if (!c.diagnosis || !c.diagnosis.trim()) return false;
                  return true;
                });
                return docCons
                  .sort((a, b) => b.date - a.date)
                  .map(c => (
                    <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-4">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <p className="font-bold text-slate-800">{c.patientName}</p>
                          <p className="text-xs text-slate-400">
                            {new Date(c.date).toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' })}
                            {' • '}
                            {c.consultationType === 'Nueva' ? 'Primera consulta' : 'Reconsulta'}
                          </p>
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 italic border-l-2 border-amber-300 pl-3 py-1 bg-amber-50/30 rounded-r">
                        "{c.diagnosis}"
                      </p>
                      {targetCat.kind === 'otro' && (
                        <p className="text-xs text-slate-400 mt-2">
                          Clasificado como <em>Otro: {targetCat.subtype}</em> por Gemini
                        </p>
                      )}
                    </div>
                  ));
              })()}
            </div>
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                onClick={() => setDiagnosisDetailModal({ open: false, doctorName: '', category: null })}
                className="px-5 py-2 text-sm font-bold rounded-xl bg-slate-900 text-white hover:bg-slate-800"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Rango de Fechas para Upload de Farmacia */}
      {showPharmacyUploadModal && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-emerald-500" />
                Rango de Fechas del Excel
              </h3>
              <p className="text-base text-slate-500 mt-1">Indica qué fechas abarca el archivo <strong>{pendingUploadFile?.name}</strong></p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-1 block">Desde</label>
                  <input
                    type="date"
                    value={uploadDateStart}
                    onChange={e => setUploadDateStart(e.target.value)}
                    className="w-full text-sm font-bold px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
                  />
                </div>
                <span className="text-slate-400 mt-5 font-bold">hasta</span>
                <div className="flex-1">
                  <label className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-1 block">Hasta</label>
                  <input
                    type="date"
                    value={uploadDateEnd}
                    onChange={e => setUploadDateEnd(e.target.value)}
                    className="w-full text-sm font-bold px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
                  />
                </div>
              </div>
              <p className="text-sm text-slate-400">Si es un solo día, selecciona la misma fecha en ambos campos.</p>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                onClick={() => { setShowPharmacyUploadModal(false); setPendingUploadFile(null); }}
                className="px-4 py-2.5 text-sm font-bold rounded-xl text-slate-500 hover:bg-slate-100 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={confirmPharmacyUpload}
                disabled={uploadingPharmacy}
                className="px-6 py-2.5 text-sm font-bold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                {uploadingPharmacy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                Subir Reporte
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Mega Resumen */}
      {showMegaExportModal && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="p-6 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Download className="w-5 h-5 text-brand-600" />
                Mega Resumen de Reportes
              </h3>
              <p className="text-base text-slate-500 mt-1">
                Exporta un resumen completo de todas las secciones del dashboard.
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-slate-50 rounded-2xl p-4">
                <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-2">Rango actual del dashboard</p>
                <p className="text-base font-bold text-slate-800">{periodLabel}</p>
                <p className="text-sm text-slate-400 mt-1">Se exportará exactamente lo que se muestra en pantalla.</p>
              </div>

              <div className="bg-brand-50 rounded-2xl p-4 border border-brand-100">
                <p className="text-sm font-bold text-brand-700 mb-2">Secciones incluidas:</p>
                <div className="grid grid-cols-2 gap-2 text-sm text-brand-600">
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Resumen Ejecutivo</span>
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Calidad</span>
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Clínicas</span>
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Medicamentos</span>
                  <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Farmacia</span>
                  <span className="flex items-center gap-1 text-slate-400"><X className="w-3.5 h-3.5" /> Médicos (excluido)</span>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button onClick={() => setShowMegaExportModal(false)}
                className="px-4 py-2.5 text-sm font-bold rounded-xl text-slate-500 hover:bg-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleMegaExport} disabled={megaExporting}
                className="px-6 py-2.5 text-sm font-bold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center gap-2 disabled:opacity-50">
                {megaExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {megaExporting ? 'Generando...' : 'Descargar Excel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showTargetReferralsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowTargetReferralsModal(false)}>
          <div role="dialog" aria-modal="true" aria-label="Especialidades receptoras" className="bg-white rounded-2xl shadow-xl w-full max-w-xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-800">Especialidades receptoras</h3>
                <p className="text-sm text-slate-500">Referencias emitidas en {selectedSpecialtyLabel.toLowerCase()} durante el periodo seleccionado.</p>
              </div>
              <button type="button" aria-label="Cerrar" onClick={() => setShowTargetReferralsModal(false)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto">
              {selectedSpecialtySummary.recipients.length ? (
                <ul className="divide-y divide-slate-100">
                  {selectedSpecialtySummary.recipients.map(item => <li key={item.specialty} className="py-3 flex items-center justify-between gap-4"><span className="font-semibold text-slate-700">{item.specialty}</span><span className="rounded-full bg-pink-100 px-3 py-1 text-sm font-bold text-pink-800">{item.count}</span></li>)}
                </ul>
              ) : <p className="text-center text-slate-500 py-8">No hay referencias a especialidades en este periodo.</p>}
            </div>
          </div>
        </div>
      )}

      {showTargetSpecialtiesModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setShowTargetSpecialtiesModal(false)}>
          <div role="dialog" aria-modal="true" aria-label="Detalle de especialidades objetivo" className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-xl font-bold text-slate-900">Especialidades objetivo</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Desglose de consultas finalizadas del periodo: {periodLabel}.
                  {reportOriginFilter !== 'all' && ' El filtro de origen aplica al real; las metas se mantienen globales.'}
                </p>
              </div>
              <button type="button" aria-label="Cerrar detalle de especialidades objetivo" onClick={() => setShowTargetSpecialtiesModal(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="overflow-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="p-4" rowSpan={2}>Especialidad</th>
                    <th className="p-4 text-center border-l border-slate-200" colSpan={2}>Primera consulta</th>
                    <th className="p-4 text-center border-l border-slate-200" colSpan={2}>Reconsulta</th>
                    <th className="p-4 text-center border-l border-slate-200" colSpan={2}>Total</th>
                    <th className="p-4 text-right border-l border-slate-200" rowSpan={2}>Con receta</th>
                  </tr>
                  <tr>
                    <th className="p-3 text-right border-l border-slate-200">Real</th>
                    <th className="p-3 text-right">Meta</th>
                    <th className="p-3 text-right border-l border-slate-200">Real</th>
                    <th className="p-3 text-right">Meta</th>
                    <th className="p-3 text-right border-l border-slate-200">Real</th>
                    <th className="p-3 text-right">Meta / logro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {targetGoalRows.map(item => {
                    const goalTotal = item.goalFirst + item.goalRevisit;
                    const tone = goalTone(item.total, goalTotal);
                    return (
                      <tr key={item.specialty} className="hover:bg-slate-50">
                        <td className="p-4 font-semibold text-slate-800">{item.specialty}</td>
                        <td className="p-4 text-right font-bold text-emerald-800">{formatNumber(item.newCount)}</td>
                        <td className="p-4 text-right text-slate-600">{item.goalFirst > 0 ? formatNumber(item.goalFirst) : <span className="text-slate-400">Sin meta</span>}</td>
                        <td className="p-4 text-right font-bold text-emerald-800">{formatNumber(item.revisitCount)}</td>
                        <td className="p-4 text-right text-slate-600">{item.goalRevisit > 0 ? formatNumber(item.goalRevisit) : <span className="text-slate-400">Sin meta</span>}</td>
                        <td className="p-4 text-right font-bold text-slate-900">{formatNumber(item.total)}</td>
                        <td className={`p-4 text-right font-semibold ${goalTotal > 0 ? reportToneClasses(tone).value : 'text-slate-400'}`}>
                          {goalTotal > 0
                            ? `${formatNumber(goalTotal)} · ${((item.total / goalTotal) * 100).toFixed(1)}%`
                            : 'Sin meta'}
                        </td>
                        <td className="p-4 text-right text-slate-700">{formatNumber(item.withPrescription)}</td>
                      </tr>
                    );
                  })}
                  {targetGoalRows.length === 0 && (
                    <tr><td colSpan={8} className="p-8 text-center text-slate-500">No hay consultas de especialidades objetivo finalizadas en este periodo.</td></tr>
                  )}
                </tbody>
                {targetGoalRows.length > 0 && (
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-800">
                    <tr>
                      <td className="p-4">Total</td>
                      <td className="p-4 text-right">{formatNumber(targetGoalRows.reduce((sum, item) => sum + item.newCount, 0))}</td>
                      <td className="p-4 text-right">{targetGoalTotals.goalFirst > 0 ? formatNumber(targetGoalTotals.goalFirst) : 'Sin meta'}</td>
                      <td className="p-4 text-right">{formatNumber(targetGoalRows.reduce((sum, item) => sum + item.revisitCount, 0))}</td>
                      <td className="p-4 text-right">{targetGoalTotals.goalRevisit > 0 ? formatNumber(targetGoalTotals.goalRevisit) : 'Sin meta'}</td>
                      <td className="p-4 text-right">{formatNumber(targetGoalRows.reduce((sum, item) => sum + item.total, 0))}</td>
                      <td className="p-4 text-right">
                        {targetGoalTotals.total > 0
                          ? `${formatNumber(targetGoalTotals.total)} · ${((targetGoalRows.reduce((sum, item) => sum + item.total, 0) / targetGoalTotals.total) * 100).toFixed(1)}%`
                          : 'Sin meta'}
                      </td>
                      <td className="p-4 text-right">{formatNumber(targetGoalRows.reduce((sum, item) => sum + item.withPrescription, 0))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="flex justify-end border-t border-slate-200 p-4">
              <button type="button" onClick={() => setShowTargetSpecialtiesModal(false)} className="rounded-xl bg-slate-900 px-5 py-2.5 font-bold text-white hover:bg-slate-800">Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {showTargetFillRateModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setShowTargetFillRateModal(false)}>
          <div role="dialog" aria-modal="true" aria-label="Recetas completas por especialidad objetivo" className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-xl font-bold text-slate-900">% de recetas completas por especialidad objetivo</h3>
                <p className="mt-1 text-sm text-slate-600">Recetas surtibles al 100% con el inventario actual, del periodo {periodLabel}.</p>
              </div>
              <button type="button" aria-label="Cerrar recetas completas por especialidad objetivo" onClick={() => setShowTargetFillRateModal(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="overflow-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="p-4">Especialidad</th>
                    <th className="p-4 text-right">Recetas totales</th>
                    <th className="p-4 text-right">Completas al 100%</th>
                    <th className="p-4 text-right">% completas</th>
                    <th className="p-4 text-right">Medicamentos faltantes</th>
                    <th className="p-4 text-right">Recetas incompletas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {targetFillRateRows.map(item => (
                    <tr key={item.specialty} className="hover:bg-slate-50">
                      <td className="p-4 font-semibold text-slate-800">{item.specialty}</td>
                      <td className="p-4 text-right font-bold text-slate-800">{formatNumber(item.totalRecipes)}</td>
                      <td className="p-4 text-right font-bold text-emerald-800">{formatNumber(item.complete)}</td>
                      <td className="p-4 text-right">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${reportToneClasses(rateTone(item.totalRecipes ? item.completeRate : null, 80, 50)).badge}`}>
                          {item.totalRecipes ? `${item.completeRate.toFixed(1)}%` : '—'}
                        </span>
                      </td>
                      <td className="p-4 text-right text-amber-800">{formatNumber(item.missing)}</td>
                      <td className="p-4 text-right text-rose-800">{formatNumber(item.incomplete)}</td>
                    </tr>
                  ))}
                  {targetFillRateRows.length === 0 && (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-500">No hay recetas de especialidades objetivo en este periodo.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-4">
              <p className="text-xs text-slate-500">Informativo: estas métricas no llevan meta configurada.</p>
              <button type="button" onClick={() => setShowTargetFillRateModal(false)} className="rounded-xl bg-slate-900 px-5 py-2.5 font-bold text-white hover:bg-slate-800">Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Citas sin Expediente */}
      {showMissingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                  Citas sin Expediente Médico ({kpis.missingAppointments.length})
                </h3>
                <p className="text-base text-slate-500 mt-1">Citas marcadas como llegadas en agenda, pero sin registro de consulta.</p>
              </div>
              <button onClick={() => setShowMissingModal(false)} className="p-2 bg-slate-100 text-slate-500 rounded-full hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-0 overflow-y-auto bg-slate-50">
              <table className="w-full text-left text-base">
                <thead className="bg-white sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Fecha y Hora</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Paciente</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Médico</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Motivo</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Estado Agenda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {kpis.missingAppointments.map((appt) => {
                    const date = appointmentToDate(appt.date);
                    return (
                      <tr key={appt.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 text-slate-600 font-medium">
                          {date ? date.toLocaleString('es-GT', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                        </td>
                        <td className="p-4 text-slate-800 font-bold">{appt.patientName || 'Paciente sin nombre'}</td>
                        <td className="p-4 text-slate-600">{appt.doctorName || 'Sin médico asignado'}</td>
                        <td className="p-4 text-slate-600">{appt.reasonForConsultation || appt.reason || 'Sin especificar'}</td>
                        <td className="p-4">
                          <span className="inline-flex px-2 py-0.5 rounded-md text-sm font-bold bg-slate-100 text-slate-600">
                            {(() => {
                              const statusMap: Record<string, string> = {
                                scheduled: 'Agendada',
                                confirmed: 'Confirmada',
                                cancelled: 'Cancelada',
                                no_show: 'No asistió',
                                arrived: 'Llegó',
                                paid_checked_in: 'Pagado / En sala',
                                resident_intake: 'Con Residente',
                                in_progress: 'En consulta',
                                completed: 'Completada'
                              };
                              return statusMap[appt.status] || appt.status;
                            })()}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t border-slate-100 bg-white flex justify-end">
              <button onClick={() => setShowMissingModal(false)} className="px-5 py-2.5 rounded-xl text-base font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors">
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Especialidades */}
      {showSpecialtyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowSpecialtyModal(null)}>
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-blue-500" />
                  {showSpecialtyModal === 'total' ? 'Total Consultas' : showSpecialtyModal === 'new' ? 'Consultas Nuevas' : 'Reconsultas'} por Especialidad
                </h3>
              </div>
              <button onClick={() => setShowSpecialtyModal(null)} className="p-2 bg-slate-100 text-slate-500 rounded-full hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-0 overflow-y-auto bg-slate-50">
              <table className="w-full text-left text-base">
                <thead className="bg-white sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Especialidad</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-center">Cantidad</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {consultationBySpecialty.map((item) => {
                    const count = showSpecialtyModal === 'total' ? item.newCount + item.reCount : showSpecialtyModal === 'new' ? item.newCount : item.reCount;
                    if (count === 0) return null;
                    return (
                      <tr key={item.specialty} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 text-slate-800 font-bold">{item.specialty}</td>
                        <td className="p-4 text-center font-bold text-slate-600">{count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t border-slate-100 bg-white flex justify-end">
              <button onClick={() => setShowSpecialtyModal(null)} className="px-5 py-2.5 rounded-xl text-base font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors">
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Consultas no Finalizadas */}
      {showUnfinishedConsultationsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowUnfinishedConsultationsModal(false)}>
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-amber-500" />
                  Consultas no Finalizadas ({unfinishedConsultationsList.length})
                </h3>
                <p className="text-base text-slate-500 mt-1">Consultas que no se han cerrado correctamente.</p>
              </div>
              <button onClick={() => setShowUnfinishedConsultationsModal(false)} className="p-2 bg-slate-100 text-slate-500 rounded-full hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 border-b border-slate-100 bg-white">
              <h4 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-3">Pendientes por médico</h4>
              {unfinishedByDoctor.length ? (
                <div className="flex flex-wrap gap-2">
                  {unfinishedByDoctor.map(item => (
                    <span key={item.doctorName} className="inline-flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
                      <strong>{item.doctorName}</strong><span>{item.count} {item.count === 1 ? 'consulta' : 'consultas'}</span>
                    </span>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-500">No hay pendientes por médico.</p>}
            </div>
            <div className="p-0 overflow-y-auto bg-slate-50">
              <table className="w-full text-left text-base">
                <thead className="bg-white sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Fecha</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Paciente</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Médico</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Especialidad</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Tipo</th>
                    <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Estatus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {unfinishedConsultationsList.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-4 text-slate-600 font-medium">{new Date(c.date).toLocaleDateString('es-GT', { dateStyle: 'medium' })}</td>
                      <td className="p-4 text-slate-800 font-bold">{c.patientName}</td>
                      <td className="p-4 text-slate-600">{c.doctorName || '—'}</td>
                      <td className="p-4 text-slate-600">{c.doctorSpecialty || '—'}</td>
                      <td className="p-4 text-slate-600">{c.consultationType || '—'}</td>
                      <td className="p-4">
                        <span className="inline-flex px-2 py-0.5 rounded-md text-sm font-bold bg-amber-100 text-amber-700">
                          {CONSULTATION_STATUS_LABELS[c.status] || c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {unfinishedConsultationsList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">No hay consultas sin finalizar.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t border-slate-100 bg-white flex justify-end">
              <button onClick={() => setShowUnfinishedConsultationsModal(false)} className="px-5 py-2.5 rounded-xl text-base font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Doctores sin Recetar */}
      {showDoctorsNotPrescribingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowDoctorsNotPrescribingModal(false)}>
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                  <Stethoscope className="w-5 h-5 text-indigo-500" />
                  Consultas sin Receta ({doctorsNotPrescribingList.length})
                </h3>
                <p className="text-base text-slate-500 mt-1">Resumen de motivos por los cuales no se emitieron recetas médicas.</p>
              </div>
              <button onClick={() => setShowDoctorsNotPrescribingModal(false)} className="p-2 bg-slate-100 text-slate-500 rounded-full hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 border-b border-slate-100 bg-white">
              <h4 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-3">Consultas sin receta por médico</h4>
              {noPrescriptionByDoctor.length ? (
                <div className="flex flex-wrap gap-2">
                  {noPrescriptionByDoctor.map(item => (
                    <span key={item.doctorName} className="inline-flex items-center gap-2 rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-sm text-indigo-900">
                      <strong>{item.doctorName}</strong><span>{item.count} {item.count === 1 ? 'consulta' : 'consultas'}</span>
                    </span>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-500">No hay consultas sin receta por médico.</p>}
            </div>
            <div className="p-0 overflow-y-auto bg-slate-50 grid grid-cols-1 lg:grid-cols-3">
              <div className="lg:col-span-1 border-r border-slate-200 bg-white">
                <h4 className="p-4 font-bold text-slate-800 border-b border-slate-100">Resumen de Motivos</h4>
                <ul className="divide-y divide-slate-100">
                  {noPrescriptionReasonsSummary.map(item => (
                    <li key={item.reason} className="p-4 flex items-center justify-between hover:bg-slate-50">
                      <span className="text-base font-medium text-slate-700">{item.reason}</span>
                      <span className="text-base font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">{item.count}</span>
                    </li>
                  ))}
                  {noPrescriptionReasonsSummary.length === 0 && (
                    <li className="p-4 text-base text-slate-500 text-center">Sin datos.</li>
                  )}
                </ul>
              </div>
              
              <div className="lg:col-span-2 overflow-x-auto">
                <table className="w-full text-left text-base">
                  <thead className="bg-white sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Tipo</th>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Paciente</th>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Médico</th>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Categoría IA</th>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Razón Textual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {doctorsNotPrescribingList.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-sm font-bold ${c.consultationType === 'Nueva' ? 'bg-emerald-100 text-emerald-700' : 'bg-violet-100 text-violet-700'}`}>
                            {c.consultationType || '—'}
                          </span>
                        </td>
                        <td className="p-4 text-slate-800 font-bold">{c.patientName}</td>
                        <td className="p-4 text-slate-600">{c.doctorName || '—'}</td>
                        <td className="p-4 font-bold text-indigo-700">{c.noPrescriptionReasonCategory || 'Sin clasificar'}</td>
                        <td className="p-4 text-slate-500 italic max-w-xs truncate" title={c.noPrescriptionReasonText || ''}>
                          "{c.noPrescriptionReasonText || 'No se proporcionó motivo'}"
                        </td>
                      </tr>
                    ))}
                    {doctorsNotPrescribingList.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-slate-500">Todas las consultas tienen recetas.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="p-4 border-t border-slate-100 bg-white flex justify-end">
              <button onClick={() => setShowDoctorsNotPrescribingModal(false)} className="px-5 py-2.5 rounded-xl text-base font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Quien recetó medicamento */}
      <AnimatePresence>
        {selectedMedicationForModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setSelectedMedicationForModal(null)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]"
              onClick={e => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div>
                  <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                    <Pill className="w-5 h-5 text-indigo-500" />
                    Prescriptores de {selectedMedicationForModal.name}
                  </h3>
                  <p className="text-base text-slate-500 mt-1">
                    Producto {selectedMedicationForModal.isExternal ? 'Externo' : 'Interno'}
                  </p>
                </div>
                <button onClick={() => setSelectedMedicationForModal(null)} className="p-2 bg-slate-200 text-slate-500 rounded-full hover:bg-slate-300 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-0 overflow-y-auto">
                <table className="w-full text-left text-base">
                  <thead className="bg-white sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Médico</th>
                      <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-right">Veces Recetada (Incidencia)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {selectedMedicationModalData.map((d) => (
                      <tr key={d.name} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 text-slate-800 font-bold">{d.name}</td>
                        <td className="p-4 text-slate-600 font-bold text-right text-indigo-600 bg-indigo-50/50">{d.count}</td>
                      </tr>
                    ))}
                    {selectedMedicationModalData.length === 0 && (
                      <tr>
                        <td colSpan={2} className="p-8 text-center text-slate-500">No hay datos de prescriptores.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
                <button onClick={() => setSelectedMedicationForModal(null)} className="px-5 py-2.5 rounded-xl text-base font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors">
                  Cerrar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Marcas por Molécula */}
      <AnimatePresence>
        {selectedMoleculeForModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => { setSelectedMoleculeForModal(null); setMoleculeModalTab('internal'); }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              className="bg-white rounded-3xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]"
              onClick={e => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div>
                  <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-indigo-500" />
                    Marcas de {selectedMoleculeForModal}
                  </h3>
                  <p className="text-base text-slate-500 mt-1">
                    {selectedMoleculeBrands.total} recetas en total
                  </p>
                </div>
                <button onClick={() => { setSelectedMoleculeForModal(null); setMoleculeModalTab('internal'); }} className="p-2 bg-slate-200 text-slate-500 rounded-full hover:bg-slate-300 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-slate-200 bg-slate-50/50">
                <button
                  onClick={() => setMoleculeModalTab('internal')}
                  className={`flex-1 px-4 py-3 text-sm font-bold uppercase tracking-widest transition-all border-b-2 ${
                    moleculeModalTab === 'internal'
                      ? 'border-emerald-500 text-emerald-700 bg-emerald-50/50'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Internos ({selectedMoleculeBrands.internal.length})
                </button>
                <button
                  onClick={() => setMoleculeModalTab('external')}
                  className={`flex-1 px-4 py-3 text-sm font-bold uppercase tracking-widest transition-all border-b-2 ${
                    moleculeModalTab === 'external'
                      ? 'border-amber-500 text-amber-700 bg-amber-50/50'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Externos ({selectedMoleculeBrands.external.length})
                </button>
                <button
                  onClick={() => setMoleculeModalTab('doctors')}
                  className={`flex-1 px-4 py-3 text-sm font-bold uppercase tracking-widest transition-all border-b-2 ${
                    moleculeModalTab === 'doctors'
                      ? 'border-indigo-500 text-indigo-700 bg-indigo-50/50'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Doctores ({selectedMoleculeDoctors.length})
                </button>
              </div>

              <div className="p-0 overflow-y-auto flex-1">
                <AnimatePresence mode="wait">
                  {moleculeModalTab === 'internal' ? (
                    <motion.div
                      key="internal"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      transition={{ duration: 0.15 }}
                    >
                      {selectedMoleculeBrands.internal.length === 0 ? (
                        <div className="p-8 text-center text-slate-400">
                          <p className="text-base">Esta molécula no se vende en inventario interno.</p>
                        </div>
                      ) : (
                        <table className="w-full text-left text-base">
                          <thead className="bg-white sticky top-0 border-b border-slate-200">
                            <tr>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Marca Comercial</th>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Proveedor</th>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-right">Recetas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {selectedMoleculeBrands.internal.map(brand => (
                              <tr key={brand.name} className="hover:bg-slate-50 transition-colors">
                                <td className="p-4 text-slate-800 font-bold">{brand.name}</td>
                                <td className="p-4">
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                                    Inventario
                                  </span>
                                  {brand.providers.map(p => (
                                    <span key={p} className="ml-1 inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                                      {p}
                                    </span>
                                  ))}
                                </td>
                                <td className="p-4 text-slate-600 font-bold text-right text-emerald-600 bg-emerald-50/50">{brand.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </motion.div>
                  ) : moleculeModalTab === 'external' ? (
                    <motion.div
                      key="external"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      transition={{ duration: 0.15 }}
                    >
                      {selectedMoleculeBrands.external.length === 0 ? (
                        <div className="p-8 text-center text-slate-400">
                          <p className="text-base">Esta molécula no se receta de forma externa.</p>
                        </div>
                      ) : (
                        <table className="w-full text-left text-base">
                          <thead className="bg-white sticky top-0 border-b border-slate-200">
                            <tr>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Marca Comercial</th>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Proveedor</th>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-right">Recetas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {selectedMoleculeBrands.external.map(brand => (
                              <tr key={brand.name} className="hover:bg-slate-50 transition-colors">
                                <td className="p-4 text-slate-800 font-bold">{brand.name}</td>
                                <td className="p-4">
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
                                    Externo
                                  </span>
                                  {brand.providers.map(p => (
                                    <span key={p} className="ml-1 inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                                      {p}
                                    </span>
                                  ))}
                                </td>
                                <td className="p-4 text-slate-600 font-bold text-right text-amber-600 bg-amber-50/50">{brand.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="doctors"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      transition={{ duration: 0.15 }}
                    >
                      {selectedMoleculeDoctors.length === 0 ? (
                        <div className="p-8 text-center text-slate-400">
                          <p className="text-base">Ningún doctor ha recetado esta molécula en el periodo seleccionado.</p>
                        </div>
                      ) : (
                        <table className="w-full text-left text-base">
                          <thead className="bg-white sticky top-0 border-b border-slate-200">
                            <tr>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Doctor</th>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest">Especialidad</th>
                              <th className="p-4 text-sm text-slate-500 uppercase font-bold tracking-widest text-right">Recetas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {selectedMoleculeDoctors.map(doc => (
                              <tr key={doc.doctorId} className="hover:bg-slate-50 transition-colors">
                                <td className="p-4">
                                  <div className="flex items-center gap-2">
                                    <Stethoscope className="w-4 h-4 text-indigo-500" />
                                    <span className="text-slate-800 font-bold">{doc.doctorName}</span>
                                  </div>
                                </td>
                                <td className="p-4 text-slate-500">{doc.specialty || '—'}</td>
                                <td className="p-4 text-slate-600 font-bold text-right text-indigo-600 bg-indigo-50/50">{doc.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
                <button onClick={() => { setSelectedMoleculeForModal(null); setMoleculeModalTab('internal'); }} className="px-5 py-2.5 rounded-xl text-base font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors">
                  Cerrar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

