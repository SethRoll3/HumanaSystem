
export interface UserProfile {
  uid: string;
  email: string;
  role: 'doctor' | 'licenciado' | 'admin' | 'receptionist' | 'nurse' | 'resident' | 'asistente' | 'cashier';
  name: string;
  specialty?: string;
  specialties?: string[];
  isActive?: boolean; // New field for soft delete
  signatureUrl?: string; // URL of the uploaded signature image
  digitalCertData?: {
    fileUrl: string; // La URL del .p12 en Storage
    issuedBy: string; // Entidad emisora (ej. Avosi, Camara de Comercio)
    issuedTo: string; // Nombre en el certificado
    serialNumber: string; // Serial único
    expiryDate: string; // Fecha vencimiento
  };
  weeklySchedule?: DoctorWeeklySchedule; // NUEVO: Patrón de horario semanal fijo
}

export interface DoctorWeeklySchedule {
  [dayOfWeek: number]: {
    mode: 'available' | 'unavailable';
    startTime?: string;
    endTime?: string;
    updatedAt?: any;
  };
}

export enum PatientOrigin {
  PROPIO = 'Propio',
  IGSS = 'IGSS',
  ESTADO = 'Estado',
}

export interface PatientFile {
  name: string;
  url: string;
  type: string;
  uploadedAt: number;
}

export interface LabResultFile {
  examName: string;
  name: string;
  url: string;
  type: string;
  uploadedAt: number;
  uploadedBy: string;
  /** Categoría clínica del resultado. */
  examType?: 'laboratorio' | 'resonancia' | 'eeg';
  /** Fecha en que se realizó el examen (no la fecha de carga). */
  examDate?: number;
}

export interface StudyFile {
  name: string;
  url: string;
  mimeType: string;
  uploadedAt: number;
  uploadedBy: string;
}

export interface StudyResult {
  id: string;
  studyType: 'resonancia' | 'eeg';
  orderId?: string;
  examName: string;
  examDate: number;
  examFiles: StudyFile[];
  readingText?: string;
  readingFiles: StudyFile[];
  uploadedAt: number;
  uploadedBy: string;
}

export interface ReportedMedication {
  id: string;
  name: string;
  dose: string;
  frequency: string;
  status: 'current' | 'completed';
  updatedAt: number;
  updatedBy: string;
  completedAt?: number;
}

export interface Patient {
  id: string; // Firebase ID
  dpi?: string;
  isMinor?: boolean;
  billingCode?: string; // "Código del sistema de facturación"

  fullName: string;
  /** Nombre conversacional usado por el equipo y el acompañante. */
  preferredName?: string;
  occupation?: string; // New Occupation Field
  photoUrl?: string;

  // New Contact Fields
  phone?: string;
  email?: string;
  responsibleName?: string; // "No hay" if check is true
  responsiblePreferredName?: string; // Nombre usual del cuidador
  responsiblePhone?: string;
  responsibleEmail?: string;
  
  // Emergency Contact & Audit
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  createdByEmail?: string;
  creatorName?: string;

  // Address Fields
  address?: {
    country: string;
    department?: string;
    municipality?: string;
    zone?: string;
  };

  // Context Fields
  previousTreatment?: 'IGSS' | 'Medico Privado' | 'Hospital Nacional' | 'No ha estado en tratamiento';
  previousTreatmentDetail?: string;
  referralChannel?: string;
  careCenter?: 'Hospital' | 'Humana';

  // Legacy fields made optional for the new "Quick Create" flow
  age?: number;
  birthDate?: string; // NUEVO: Fecha de nacimiento (ISO string YYYY-MM-DD)
  gender?: 'M' | 'F' | 'masculino' | 'femenino';
  origin?: PatientOrigin | string;
  protocol_code?: string;
  medical_history?: string;
  /** Medicamentos que el paciente refiere tomar actualmente, en texto libre. */
  currentMedications?: string;
  /** Registro independiente de la ficha clínica; conserva tratamientos actuales y finalizados. */
  reportedMedications?: ReportedMedication[];

  // NEW: Attached files for medical history
  historyFiles?: PatientFile[];

  // NEW: Assigned asistente (acompañamiento de pacientes)
  assignedAsistenteId?: string;

  // Plan de fidelidad (asignado por la asistente de acompañamiento)
  loyaltyPlan?: 'si' | 'no' | 'sin_definir';
  loyaltyPlanUpdatedAt?: number;
  loyaltyPlanUpdatedBy?: string;

  createdAt?: any;
}

export interface Medicine {
  id: string;
  code?: string; // NUEVO: Código interno (ej. FAR0001)
  name: string;
  brandName?: string;
  activeIngredient?: string;
  stock: number;
  units_per_box: number;
  price: number; // Precio Público
  cost?: number; // NUEVO: Costo interno
  presentation: string; // "Medida" en el Excel
  category?: string;
  isExternal?: boolean;
}

// NUEVO: Interfaz para el Catálogo de Laboratorios
export interface LaboratoryItem {
  id: string;
  code?: string; // LAB0001
  name: string; // Descripcion
  measure?: string; // Medida (U)
  cost?: number;
  price: number;
}

export interface PrescriptionItem {
  medId: string;
  name: string;
  quantity: number;
  dosage: string; // Now optional/flexible
  duration_days: number | string;
  isExternal: boolean;
  units_per_box?: number;
  presentation?: string;
  treatmentDecision?: 'maintained' | 'dose_adjusted';
  previousDosage?: string;
  previousPrescriptionDate?: number;
}

export interface PrescriptionGroup {
  id: string;
  title: string;
  items: PrescriptionItem[];
  notes: string;
}

// --- NEW PATHOLOGY STRUCTURE ---
export interface Pathology {
  id?: string;
  name: string;
  exams: string[]; // List of mandatory exams for this pathology
}

// Simplified Specialty (Just name now)
export interface Specialty {
  id?: string;
  name: string;
}

export interface Clinic {
  id?: string;
  name: string;
  code?: string;
  isActive?: boolean;
}

// --- UPDATED REFERRAL GROUP ---
export interface ReferralGroup {
  id: string; // Unique ID for keying
  pathology: string; // The selected profile/pathology name (kept for backward compat)
  exams: string[];
  note?: string; // Specific note for this pathology
  profileId?: string; // Diagnostic profile ID (new system)
}

// --- SPECIALTY REFERRAL ---
export interface SpecialtyReferral {
  id: string;
  specialty: string;
  note?: string;
}

export interface ResonanceOrder {
  id?: string;
  source?: 'manual' | 'profile';
  examName?: string;
  probableDiagnosis?: string;
  attentionNotes?: string;
  sendResultsTo?: string;
}

export interface EegOrder {
  id?: string;
  source?: 'manual' | 'profile';
  examName?: string;
  duration?: string;
  probableDiagnosis?: string;
  cctcg?: boolean;
  cpc?: boolean;
  cpcSecGeneralizadas?: boolean;
  ausencias?: boolean;
  crisisMioclonicas?: boolean;
  crisisEstaticas?: boolean;
  specialIndications?: string;
  medicatedWith?: string;
  videoMonitoringHours?: string;
  videoMonitoringSleepDeprivation?: 'Si' | 'No';
  ictalVideoHours?: string;
  ictalSleepDeprivation?: 'Si' | 'No';
  spikeDetection64?: boolean;
  spikeDetection128?: boolean;
  spikeDetectionHours?: string;
  p300?: boolean;
}

export interface Consultation {
  id?: string;
  status: 'waiting' | 'in_progress' | 'finished' | 'delivered' | 'abandoned'; // Workflow Status Updated
  paymentReceipt?: string; // Boleta de Pago
  paymentAmount?: number; // NUEVO: Valor de la boleta para contabilidad
  consultationType?: 'Nueva' | 'Reconsulta';

  receptionistId?: string; // Who created the check-in
  doctorId?: string; // Who is attending
  patientId: string;
  patientName?: string;
  patientIsForeign?: boolean; // NEW: Indica si el paciente es foráneo (no del depto Guatemala)
  doctorName?: string;
  doctorSpecialty?: string;
  date: number;
  finishedAt?: number; // Date.now() cuando doctor finaliza la consulta
  appointmentId?: string;

  // Clinical Data (Can be null initially)
  vitals?: {
    temp: number;
    weight: number;
    pressure: string;
  };
  diagnosis?: string;
  clinicalSummary?: string; // Resumen de consulta (StepDiagnosis) — distinto del diagnóstico médico
  /** Plan de estudio y tratamiento indicado por el médico. */
  studyAndTreatmentPlan?: string;

  // Referral Section - Updated
  referralGroups?: ReferralGroup[];
  referralNote?: string;

  // Step 4: Referrals to Specialists
  specialtyReferrals?: SpecialtyReferral[];

  mentalHealthObservation?: string;

  medicalNote?: string; // Nota Médica libre del doctor
  prescription?: PrescriptionItem[];
  prescriptionGroups?: PrescriptionGroup[];
  prescriptionNotes?: string; // New field for general prescription observations
  prescriptionNumber?: string;
  noPrescriptionReasonText?: string;
  noPrescriptionReasonCategory?: string;
  exams?: string[];
  labResults?: LabResultFile[];
  studyResults?: StudyResult[];
  reviewedLabExams?: string[];
  reviewedStudyResults?: string[];
  unreviewedLabExamsAcknowledged?: string[];
  reviewedVitals?: string[];

  signature?: {
    type: 'biometric' | 'digital_token' | 'image' | 'manual' | 'digital_p12';
    url?: string;
    tokenHash?: string;
    signerName?: string;
    signatureDate?: number;
    certificateSerial?: string;
  };

  followUpRequired?: boolean;
  followUpText?: string;
  followUpRequestText?: string;
  followUpDays?: number;
  followUpEstimatedDate?: number;
  importantNotices?: string;
  importantNoticesSeenBy?: string[];
  emotionalEvaluationSelections?: string[];

  // NUEVO: Datos de especialidad (Fichas dinámicas)
  specialtyData?: Record<string, any>;
  specialtyFormId?: string;
  reason?: string;
  reasonForConsultation?: string; // Especialidad seleccionada al agendar
  /** Motivo de consulta escrito a mano por el residente (se muestra con prioridad). */
  residentReasonForConsultation?: string;
  resonanceOrders?: ResonanceOrder[];
  eegOrders?: EegOrder[];

  // Track printing status for each doc
  printedDocs?: {
    prescription?: boolean;
    labs?: boolean;
    report?: boolean;
    fullFicha?: boolean;
    resonanceOrders?: boolean;
    eegOrders?: boolean;
    medicalNote?: boolean;
  };

  deliveredAt?: number;
  deliveredBy?: string;
  nonPrintReason?: string; // Reason for not printing docs when delivering

  // NEW: Track confirmed empty fields
  omittedFields?: { [key: string]: boolean | string };

  // Epilepsy classification
  epilepsyType?: string;
  epilepsyEtiologies?: string[];
  epilepsyCrisisTypes?: string[];
}

export interface MonthlyTarget {
  id?: string;
  yearMonth: string; // YYYY-MM
  targetPercent: number; // 0-100, meta de % de recetas del mes
  updatedAt?: number;
  updatedBy?: string;
}

// --- NUEVO SISTEMA DE METAS DE CONSULTA (basado en Meta 2026.xlsx) ---

export type SpecialtyCategory = 'objetivo' | 'derivada';

export interface SpecialtyMonthlyGoal {
  specialty: string;           // 'Epilepsia', 'Parkinson', etc.
  category: SpecialtyCategory;
  values: number[];            // 12 valores (Ene-Dic)
}

export interface ConsultationTypeGoals {
  total: number[];             // 12 totales mensuales (se calculan o se guardan)
  specialties: SpecialtyMonthlyGoal[];
}

export interface AnnualConsultationGoals {
  id?: string;
  year: number;
  primeraConsulta: ConsultationTypeGoals;
  reconsulta: ConsultationTypeGoals;
  updatedAt?: number;
  updatedBy?: string;
}

export interface AnnualBusinessGoals {
  id?: string;
  year: number;
  firstConsultations: number;
  targetConsultations: number;
  pharmacyUnits: number;
  pharmacyRevenue: number;
  pharmacyMarginPercent: number;
  diagnosticUnits: number;
  diagnosticRevenue: number;
  diagnosticMarginPercent: number;
  updatedAt?: number;
  updatedBy?: string;
}

export interface AppNotification {
  id?: string;
  title: string;
  message: string;
  timestamp: any; // Firestore Timestamp
  read: boolean;
  targetRole?: 'nurse' | 'admin' | 'all' | 'doctor' | 'licenciado' | 'receptionist' | 'asistente'; // Made optional to support specific user targeting
  targetUserId?: string; // NEW: Target specific user (e.g. specific doctor)
  type: 'info' | 'success' | 'alert';
}

// --- MODULE 2: APPOINTMENTS SYSTEM ---

export type AppointmentStatus =
  | 'scheduled'        // Cita agendada (Gris)
  | 'confirmed_phone'  // Confirmada por teléfono (Amarillo)
  | 'paid_checked_in'  // Pagada en caja / En sala (Verde) - Esperando residente
  | 'resident_intake'  // Evaluación por médico residente completada (Azul claro) - Listo para consulta
  | 'in_progress'      // En consulta (Azul)
  | 'completed'        // Finalizada
  | 'cancelled'        // Cancelada
  | 'no_show';         // No se presentó

export interface Appointment {
  id?: string;
  patientId: string;
  patientName: string; // Desnormalizado para búsquedas rápidas
  doctorId: string;
  doctorName: string; // Desnormalizado
  consultationType: 'Nueva' | 'Reconsulta';
  goToNurse?: boolean;
  residentClinicalCompleted?: boolean;
  residentSpecialtyFormId?: string | null;
  residentSpecialtyFormName?: string | null;
  residentSpecialtyData?: Record<string, any>;
  /** Motivo de consulta escrito a mano por el residente (texto libre). */
  residentReasonForConsultation?: string;
  residentReasonRecordedAt?: number;
  residentReasonRecordedBy?: string;
  nurseVitals?: {
    values: Record<string, string>;
    recordedAt: number;
    recordedBy: string;
  };

  // Timeframe
  date: any; // Timestamp (Fecha y hora de inicio)
  endDate: any; // Timestamp (Fecha y hora de fin estimada)

  status: AppointmentStatus;
  reason?: string; // Motivo / observaciones de la cita (campo legacy, se mantiene por compatibilidad)
  reasonForConsultation?: string; // NUEVO: Razón de consulta (Especialidad)
  modality?: 'Virtual' | 'Presencial'; // NUEVO: Modalidad de la cita
  isIGSS?: boolean;
  igssType?: 'Consulta normal' | 'Evaluación básica' | 'Evaluación avanzada' | 'Evaluación prequirúrgica';

  // CRM Tracking
  createdAt: any;
  createdBy: string; // User ID

  confirmedAt?: any;
  confirmedBy?: string; // Recepcionista que llamó
  confirmationMethod?: 'En Persona' | 'Por Teléfono' | 'Por WhatsApp'; // NUEVO CAMPO

  paymentReceipt?: string; // Número de boleta (Requisito para pasar a consulta)
  paymentAmount?: number;
  paidAt?: any;
  paidBy?: string; // Cajero/Recepcionista que cobró
  duration?: number; // Duración en minutos
  outOfSchedule?: boolean; // Cita fuera del horario del doctor

  // Sesión de Amiguis (acompañamiento posterior a la consulta)
  amiguisSessionId?: string;
  amiguisStartedAt?: number;
  amiguisFinalizedAt?: number;
  amiguisFinalizedBy?: string;

  // Control de tiempo: recepción marca ingreso/salida del paciente
  checkedInAt?: number;   // timestamp cuando recepción marca "Paciente Ingresó"
  checkedInBy?: string;   // UID de quien marcó ingreso
  checkedOutAt?: number;  // timestamp cuando recepción marca "Paciente Salió"
  checkedOutBy?: string;  // UID de quien marcó salida
  autoCheckedOut?: boolean;       // true si se cerró automáticamente
  autoCheckedOutAt?: number;      // timestamp del auto-cierre
  timeCounted?: boolean;          // si el tiempo se contabiliza en reportes (default: true)
  countTimeDecision?: 'auto' | 'manual_yes' | 'manual_no';  // quién decidió
  countTimeDecidedBy?: string;    // UID de quien decidió contabilizar
  countTimeDecidedAt?: number;    // cuándo decidió

  // Tiempo extra: inclusión opcional como tiempo trabajado
  extraTimeCounted?: boolean;
  extraTimeDecidedBy?: string;
  extraTimeDecidedAt?: number;

  // Transferencia inmediata (devolución a recepción para reasignación urgente)
  immediateTransfer?: boolean;
  immediateTransferAt?: number;
  immediateTransferBy?: string;
  immediateTransferSpecialty?: string;
  immediateTransferDeadline?: number; // timestamp + 24h
  transferFollowUpAppointmentId?: string;
  transferOriginAppointmentId?: string;
  transferAdminUid?: string;
  transferFreeConsultation?: boolean; // true si se reasignó dentro de las 24h (consulta gratis)
  authorizedBy?: string; // Admin que validó el código
  authorizationCodeUsed?: string; // Código de autorización usado (enmascarado)
}

// --- AMIGUIS: SESIONES DE ACOMPAÑAMIENTO ---

export type AmiguisMedicationAvailability =
  | 'available'
  | 'low_stock'
  | 'out_of_stock'
  | 'external'
  | 'not_found';

export interface AmiguisMedicationRecord {
  key: string;
  index: number;
  medId?: string;
  name: string;
  quantity: number;
  dosage?: string;
  isExternal: boolean;
  currentStock: number;
  availability: AmiguisMedicationAvailability;
  price: number | null;
  totalPrice: number | null;
  requiresDecision: boolean;
  taken: boolean | null;
  notTakenReason?: string;
}

export interface AmiguisLabRecord {
  name: string;
  price: number | null;
}

export interface AmiguisSession {
  id?: string;
  appointmentId: string;
  consultationId: string;
  patientId: string;
  patientName: string;
  patientPreferredName?: string;
  responsibleName?: string;
  responsiblePreferredName?: string;
  responsiblePhone?: string;
  loyaltyPlan?: 'si' | 'no' | 'sin_definir';
  assistantId: string;
  assistantName: string;
  doctorId?: string;
  doctorName?: string;
  doctorSpecialty?: string;
  consultationDate?: number;
  diagnosis?: string;
  startedAt: number;
  updatedAt: number;
  finalizedAt?: number;
  finalizedBy?: string;
  finalizedByName?: string;
  status: 'in_progress' | 'finalized';
  medications: AmiguisMedicationRecord[];
  labs: AmiguisLabRecord[];
  referrals: Array<{ specialty: string; note?: string }>;
  totals: { medication: number; lab: number };
}

// --- MODULE 3: DOCTOR SCHEDULE SYSTEM ---

export interface DoctorDaySchedule {
  id?: string;
  doctorId: string;
  doctorName: string;
  date: string; // Formato 'YYYY-MM-DD' en zona GT
  mode: 'available' | 'unavailable';
  startTime?: string; // 'HH:mm'
  endTime?: string;   // 'HH:mm'
  maxPatients?: number;
  createdAt: any;
  updatedAt?: any;
  createdBy: string;
}

export interface DoctorScheduleSettings {
  allowDoctorSelfManage: boolean;
  qualityReportTime?: string; // e.g. "16:00"
}
