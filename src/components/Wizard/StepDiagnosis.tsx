
import * as React from 'react';
import { useEffect, useState, useMemo } from 'react';
import { useFormContext } from 'react-hook-form';
import { arrayUnion, collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { History, Activity, Calendar, FileText, Stethoscope, User, Eye, X, Pill, Thermometer, EyeOff, Paperclip, Image, File, FlaskConical, Download, ExternalLink, Share2, ShieldCheck, StickyNote, AlertTriangle, Scale, Wind, HeartPulse, Droplets, ClipboardList } from 'lucide-react';
import { db } from '../../firebase/config.ts';
import { Patient, UserProfile, Consultation } from '../../types.ts';
import { motion, AnimatePresence } from 'framer-motion';
import { ReferralNotesAlert } from './ReferralNotesAlert';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { getPriorLabExamsWithResults, getUnreadPriorLabExams } from '../../utils/priorLabReview';
import { getSpecialtyColor } from '../../utils/specialtyColors';
import { StudyResultsList } from '../Patients/StudyResultsList';

interface StepDiagnosisProps {
  patient: Patient;
  currentUser: UserProfile;
  currentConsultationId?: string;
}

export const StepDiagnosis: React.FC<StepDiagnosisProps> = ({ patient, currentUser, currentConsultationId }) => {
  const { register, formState: { errors } } = useFormContext();
  const [history, setHistory] = useState<Consultation[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [expandedMedicalRecords, setExpandedMedicalRecords] = useState<Record<string, boolean>>({});
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [specialtyFilter, setSpecialtyFilter] = useState('');
  const [reviewedLabExams, setReviewedLabExams] = useState<string[]>([]);
  const [currentConsultationDate, setCurrentConsultationDate] = useState<number | undefined>();
  const [reviewingLabExam, setReviewingLabExam] = useState<string | null>(null);
  const [selectedHistoryDetail, setSelectedHistoryDetail] = useState<{ consultationId: string; section: 'labs' | 'prescription' | 'referrals' | 'nurse_notes' | 'studies' } | null>(null);
  useEffect(() => {
    if (!selectedHistoryDetail) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedHistoryDetail(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedHistoryDetail]);
  const formatFileDate = (value: any) => {
    if (!value) return 'Sin fecha';
    const date = value?.toDate ? value.toDate() : new Date(value);
    return Number.isNaN(date.getTime()) ? 'Sin fecha' : date.toLocaleDateString('es-GT');
  };

  useEffect(() => {
      if (!patient?.id) return;
      setHistory([]);
      setSelectedHistoryDetail(null);
      setLoadingHistory(true);
      const q = query(collection(db, 'consultations'), where('patientId', '==', patient.id));
      return onSnapshot(q, snapshot => {
        const data = snapshot.docs
            .map(doc => ({ id: doc.id, ...(doc.data() as any) } as Consultation))
            // FIX: Include both FINISHED and DELIVERED status
            .filter(c => c.status === 'finished' || c.status === 'delivered')
            .sort((a, b) => b.date - a.date);
            
        setHistory(data);
        setLoadingHistory(false);
      }, error => {
        console.error("Error fetching patient history", error);
        setLoadingHistory(false);
      });
  }, [patient?.id]);

  useEffect(() => {
    setReviewedLabExams([]);
    setCurrentConsultationDate(undefined);
    if (!currentConsultationId) return;
    return onSnapshot(doc(db, 'consultations', currentConsultationId), snapshot => {
      setReviewedLabExams((snapshot.data()?.reviewedLabExams as string[] | undefined) || []);
      setCurrentConsultationDate(Number(snapshot.data()?.date) || undefined);
    });
  }, [currentConsultationId]);

  const markLabExamReviewed = async (key: string) => {
    if (!currentConsultationId || reviewedLabExams.includes(key)) return;
    setReviewingLabExam(key);
    try {
      await updateDoc(doc(db, 'consultations', currentConsultationId), { reviewedLabExams: arrayUnion(key) });
    } catch (error) {
      console.error('Error al marcar examen revisado', error);
      toast.error('No se pudo guardar la revisión del examen.');
    } finally {
      setReviewingLabExam(null);
    }
  };

  const renderExam = (cons: Consultation, name: string) => {
    const key = getPriorLabExamsWithResults([cons], currentConsultationDate).find(exam => exam.name === name.trim())?.key || `${cons.id}:${name.trim()}`;
    const files = (cons.labResults || []).filter(result => result.examName?.trim() === name.trim());
    const reviewed = reviewedLabExams.includes(key);
    return (
      <div key={key} className="rounded-lg border border-sky-200 bg-white p-3 space-y-1 min-w-0">
        <p className="text-base md:text-lg font-semibold text-slate-800">{name}</p>
        {files.length > 0 ? files.map((file, index) => (
          <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noopener noreferrer" className="block text-base text-brand-700 underline break-all">Ver resultado: {file.name}</a>
        )) : <p className="text-sm text-slate-500">Resultado pendiente de cargar</p>}
        {files.length > 0 && currentConsultationId && (
          <button type="button" onClick={() => markLabExamReviewed(key)} disabled={reviewed || reviewingLabExam === key} className="text-base font-bold text-sky-800 disabled:opacity-70">
            {reviewed ? '✓ Revisado' : '□ Marcar como revisado'}
          </button>
        )}
      </div>
    );
  };

  const parseVitals = (vitalsLine: string) => {
    const result: Record<string, string> = {};
    if (!vitalsLine) return result;
    const parts = vitalsLine.split(/[|,]/).map(p => p.trim()).filter(Boolean);
    parts.forEach(part => {
      const match = part.match(/^(Peso|P\/A|FR|FC|SAT|SpO2|Temp|TEMP°C)[:\s]+(.+)/i);
      if (match) {
        let key = match[1].toLowerCase().replace('/', '_');
        if (key === 'spo2') key = 'sat';
        if (key === 'temp°c') key = 'temp';
        result[key] = match[2].trim().replace(/(Lbs\.|Lbs|mmHg|xm|%|°C)/gi, '').trim();
      }
    });
    return result;
  };

  const vitalsConfig = [
    { key: 'peso', label: 'Peso', unit: 'Lbs.', icon: Scale, color: 'text-amber-600', bg: 'bg-amber-50' },
    { key: 'p_a', label: 'P/A', unit: 'mmHg', icon: Activity, color: 'text-rose-600', bg: 'bg-rose-50' },
    { key: 'fr', label: 'FR', unit: 'xm', icon: Wind, color: 'text-sky-600', bg: 'bg-sky-50' },
    { key: 'fc', label: 'FC', unit: 'xm', icon: HeartPulse, color: 'text-red-600', bg: 'bg-red-50' },
    { key: 'sat', label: 'SpO2', unit: '%', icon: Droplets, color: 'text-blue-600', bg: 'bg-blue-50' },
    { key: 'temp', label: 'Temp', unit: '°C', icon: Thermometer, color: 'text-orange-600', bg: 'bg-orange-50' },
  ];

  const medicalHistoryEntries = useMemo(() => {
    const text = (patient?.medical_history || '').trim();
    if (!text) return [];
    return text.split(/\n{2,}/).map((block, idx) => {
      const lines = block.split('\n').map(line => line.trim()).filter(Boolean);
      const headerLine = lines.find(line => line.startsWith('[Enfermería:')) || '';
      const vitalsLine = lines.find(line =>
        /Peso:|P\/A:|FR:|FC:|SAT:|SpO2:|Temp:|TEMP°C:/i.test(line)
      ) || '';
      const obsLine = lines.find(line => line.toLowerCase().startsWith('observaciones:')) || '';
      const otherLines = lines.filter(line => line !== headerLine && line !== vitalsLine && line !== obsLine);
      const parsedVitals = parseVitals(vitalsLine);
      // Parse header for nurse name and date
      let nurseName = '';
      let nurseDate = '';
      if (headerLine) {
        const hMatch = headerLine.match(/\[Enfermería:\s*(.+?)\s*-\s*(.+?)\]/);
        if (hMatch) {
          nurseName = hMatch[1].trim();
          nurseDate = hMatch[2].trim();
        }
      }
      return {
        id: `${idx}-${lines.length}`,
        headerLine,
        vitalsLine,
        obsLine,
        otherLines,
        parsedVitals,
        nurseName,
        nurseDate,
        raw: block.trim()
      };
    });
  }, [patient?.medical_history]);

  const filteredHistory = useMemo(() => {
    if (!specialtyFilter) return history;
    return history.filter(c => (c as any).doctorSpecialty === specialtyFilter);
  }, [history, specialtyFilter]);

  const availableSpecialties = useMemo(() => {
    const set = new Set<string>();
    history.forEach(c => {
      const spec = (c as any).doctorSpecialty;
      if (spec) set.add(spec);
    });
    return Array.from(set).sort();
  }, [history]);

  const unreadLabExams = useMemo(() => getUnreadPriorLabExams(history, reviewedLabExams, currentConsultationDate), [history, reviewedLabExams, currentConsultationDate]);
  const selectedDetailConsultation = history.find(consultation => consultation.id === selectedHistoryDetail?.consultationId);

  const getOptionalExams = (c: Consultation) => {
      const allExams = c.exams || [];
      const groupedExams = new Set<string>();
      c.referralGroups?.forEach(g => (g.exams ?? []).forEach(e => groupedExams.add(e)));
      return allExams.filter(e => !groupedExams.has(e));
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      <div className="flex items-center justify-between border-b pb-3 mb-4">
        <h3 className="text-xl font-bold text-slate-800">Expediente Clínico</h3>
        <span className="text-sm font-medium text-brand-600 bg-brand-50 px-3 py-1 rounded-full">Paso 1 de 4</span>
      </div>

      <ReferralNotesAlert
        patientId={patient.id}
        doctorSpecialties={currentUser.specialties || (currentUser.specialty ? [currentUser.specialty] : [])}
      />
      {unreadLabExams.length > 0 && (
        <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold"><AlertTriangle className="inline h-4 w-4 mr-1" /> Hay {unreadLabExams.length} examen{unreadLabExams.length === 1 ? '' : 'es'} anterior{unreadLabExams.length === 1 ? '' : 'es'} con resultado sin marcar como revisado{unreadLabExams.length === 1 ? '' : 's'}.</p>
          <button type="button" onClick={() => setSelectedHistoryDetail({ consultationId: unreadLabExams[0].consultationId, section: 'labs' })} className="rounded-lg bg-amber-700 px-3 py-2 text-sm font-bold text-white hover:bg-amber-800">Ver laboratorios</button>
        </div>
      )}
      
      {/* --- SECCIÓN A: HISTORIAL (TOP) --- */}
      <div className="space-y-6">
          {/* A1. Consultas Previas con filtros (ocupa todo el ancho) */}
          <motion.div 
             initial={{ y: -10, opacity: 0 }}
             animate={{ y: 0, opacity: 1 }}
             transition={{ delay: 0.1 }}
             className="bg-slate-50 border border-slate-200 rounded-2xl p-3 shadow-sm flex flex-col gap-3"
          >
             <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                 <h4 className="font-bold text-slate-800 flex items-center gap-2 text-base">
                     <Activity className="w-5 h-5 text-brand-600"/> Consultas Previas ({filteredHistory.length})
                 </h4>
                 {availableSpecialties.length > 0 && (
                     <div className="flex items-center gap-2">
                         <label className="text-xs font-bold text-slate-500 uppercase">Especialidad:</label>
                         <select
                             value={specialtyFilter}
                             onChange={(e) => setSpecialtyFilter(e.target.value)}
                             className="px-3 py-1.5 rounded-xl text-sm font-bold border border-slate-200 bg-white text-slate-700 hover:border-brand-300 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 outline-none transition-all cursor-pointer"
                         >
                             <option value="">Todas</option>
                             {availableSpecialties.map(spec => (
                                 <option key={spec} value={spec}>{spec}</option>
                             ))}
                         </select>
                     </div>
                 )}
             </div>
             
             {loadingHistory ? (
                <div className="flex items-center justify-center py-6">
                    <p className="text-sm text-slate-400 animate-pulse">Cargando...</p>
                </div>
             ) : history.length === 0 ? (
                <div className="text-center py-6">
                     <p className="text-sm text-slate-500 italic">No hay consultas finalizadas previas.</p>
                </div>
             ) : (
                <div className="space-y-4 max-h-[600px] overflow-y-auto custom-scrollbar pr-2">
                   {filteredHistory.map((cons) => {
                     const consDate = new Date(cons.date);
                     const consKey = (cons.id as string) || String(cons.date);
                     const hasPrescription = (cons.prescription && cons.prescription.length > 0) || !!cons.prescriptionNotes;
                     const hasLabsSection =
                       (cons.referralGroups && cons.referralGroups.length > 0) ||
                       (cons.exams && cons.exams.length > 0) ||
                       !!cons.referralNote || !!cons.labResults?.length;
                     const hasSpecialtyRefs = !!(cons.specialtyReferrals && cons.specialtyReferrals.length > 0);
                     const hasStudySection = (cons.resonanceOrders?.length || 0) + (cons.eegOrders?.length || 0) + (cons.studyResults?.length || 0) > 0;
                     const hasNurseNotes = !!cons.followUpText;
                      const hasVitals = !!cons.vitals;
                      const hasMentalObservation = !!cons.mentalHealthObservation;
                      const specialtyTokens = getSpecialtyColor(cons.reasonForConsultation || (cons as any).doctorSpecialty || cons.reason);

                      return (
                       <div
                         key={consKey}
                         className={`relative overflow-hidden rounded-2xl border p-4 md:p-5 space-y-4 shadow-sm ${specialtyTokens.bg} ${specialtyTokens.border}`}
                       >
                         <span className={`absolute left-0 top-4 bottom-4 w-1 rounded-r-full ${specialtyTokens.accent}`} aria-hidden="true" />
                         <div className="flex flex-wrap items-center gap-3 pl-2">
                           <div className={`p-2 rounded-xl border ${specialtyTokens.chipBg} ${specialtyTokens.chipText} ${specialtyTokens.chipBorder}`}>
                             <Calendar className="w-4 h-4" />
                           </div>
                           <span className="text-sm font-extrabold text-slate-900">
                             {consDate.toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'medium' })}
                             <span className="text-[11px] text-slate-500 font-normal ml-1">
                               {consDate.toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}
                             </span>
                           </span>
                           <span className="text-xs font-bold text-slate-700">
                             Dr. {cons.doctorName?.replace('Dr. ', '') || 'Sin nombre'}
                           </span>
                           {(cons as any).doctorSpecialty && (
                             <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/70 text-slate-600 border border-slate-200 uppercase tracking-wide">
                               {(cons as any).doctorSpecialty}
                             </span>
                           )}
                           {cons.consultationType !== 'Reconsulta' && (cons.residentReasonForConsultation || cons.reasonForConsultation || cons.reason) && (
                             <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${specialtyTokens.chipBg} ${specialtyTokens.chipText} ${specialtyTokens.chipBorder}`}>
                               <span className="uppercase tracking-wide">Motivo de consulta:</span>{' '}
                               {cons.residentReasonForConsultation || cons.reasonForConsultation || cons.reason}
                             </span>
                           )}
                         </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {hasVitals && cons.vitals && (
                            <div className="md:col-span-2">
                              <div className="flex items-center gap-2 mb-2">
                                <div className="bg-amber-100 text-amber-700 p-1.5 rounded-lg border border-amber-200">
                                  <Thermometer className="w-3 h-3" />
                                </div>
                                <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">Signos Vitales</p>
                              </div>
                              <div className="p-3 bg-white border border-slate-200 rounded-xl flex flex-wrap gap-x-6 gap-y-1 text-xs md:text-sm text-slate-700">
                                <span><strong className="font-semibold">Temperatura:</strong> {cons.vitals.temp} °C</span>
                                <span><strong className="font-semibold">Peso:</strong> {cons.vitals.weight} Lbs.</span>
                                <span><strong className="font-semibold">Presión arterial:</strong> {cons.vitals.pressure}</span>
                              </div>
                            </div>
                          )}
                          <div className="md:col-span-2 space-y-5">
                            <div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                                <div className="bg-slate-800 text-white p-2 rounded-lg">
                                  <Stethoscope className="w-4 h-4" />
                                </div>
                                <p className="text-sm md:text-base font-bold text-slate-700 uppercase tracking-wide">Datos subjetivos y objetivos</p>
                                {!cons.clinicalSummary && (
                                  <span className="text-xs text-slate-400 italic font-normal normal-case tracking-normal">Sin registro.</span>
                                )}
                              </div>
                              {cons.clinicalSummary && (
                                <div className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 text-slate-800 text-xl md:text-2xl leading-relaxed whitespace-pre-line break-words">
                                  {cons.clinicalSummary}
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                                <div className="bg-slate-800 text-white p-2 rounded-lg">
                                  <FileText className="w-4 h-4" />
                                </div>
                                <p className="text-sm md:text-base font-bold text-slate-700 uppercase tracking-wide">Diagnóstico</p>
                                {!cons.diagnosis && (
                                  <span className="text-xs text-slate-400 italic font-normal normal-case tracking-normal">Sin registro.</span>
                                )}
                              </div>
                              {cons.diagnosis && (
                                <div className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 text-slate-800 text-xl md:text-2xl leading-relaxed whitespace-pre-line break-words">
                                  {cons.diagnosis}
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                                <div className="bg-slate-800 text-white p-2 rounded-lg">
                                  <ClipboardList className="w-4 h-4" />
                                </div>
                                <p className="text-sm md:text-base font-bold text-slate-700 uppercase tracking-wide">Plan de estudio y tratamiento</p>
                                {!cons.studyAndTreatmentPlan && (
                                  <span className="text-xs text-slate-400 italic font-normal normal-case tracking-normal">Sin registro.</span>
                                )}
                              </div>
                              {cons.studyAndTreatmentPlan && (
                                <div className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 text-slate-800 text-xl md:text-2xl leading-relaxed whitespace-pre-line break-words">
                                  {cons.studyAndTreatmentPlan}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="md:col-span-2 flex flex-wrap gap-2">
                            <button type="button" disabled={!hasPrescription} onClick={() => setSelectedHistoryDetail({ consultationId: consKey, section: 'prescription' })} className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-2"><Pill className="h-4 w-4" /> Ver receta</button>
                            <button type="button" disabled={!hasLabsSection} onClick={() => setSelectedHistoryDetail({ consultationId: consKey, section: 'labs' })} className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-bold text-sky-800 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-2"><FlaskConical className="h-4 w-4" /> Ver laboratorios {unreadLabExams.some(exam => exam.consultationId === consKey) && <span className="rounded-full bg-amber-600 px-2 py-0.5 text-xs text-white">Pendiente</span>}</button>
                            <button type="button" disabled={!hasStudySection} onClick={() => setSelectedHistoryDetail({ consultationId: consKey, section: 'studies' })} className="rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-bold text-violet-800 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-2"><Stethoscope className="h-4 w-4" /> Ver estudios</button>
                            <button type="button" disabled={!hasSpecialtyRefs} onClick={() => setSelectedHistoryDetail({ consultationId: consKey, section: 'referrals' })} className="rounded-xl border border-pink-300 bg-pink-50 px-4 py-2 text-sm font-bold text-pink-800 hover:bg-pink-100 disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-2"><Share2 className="h-4 w-4" /> Ver referencias</button>
                            <button type="button" disabled={!hasNurseNotes} onClick={() => setSelectedHistoryDetail({ consultationId: consKey, section: 'nurse_notes' })} className="rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-bold text-violet-800 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Ver notas de enfermería</button>
                          </div>
                          {hasMentalObservation && (
                            <div className="md:col-span-2">
                              <div className="flex items-center gap-2 mb-2">
                                <div className="bg-slate-100 text-slate-700 p-1.5 rounded-lg border border-slate-200">
                                  <Thermometer className="w-3 h-3" />
                                </div>
                                <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                                  Observaciones
                                </p>
                              </div>
                              <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2 text-xs md:text-sm text-slate-700">

                                {hasMentalObservation && cons.mentalHealthObservation && (
                                  <div>
                                    <p className="font-semibold mb-1">Observación de salud mental</p>
                                    <p className="italic">{cons.mentalHealthObservation}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                        </div>
                      </div>
                     );
                   })}
                </div>
             )}
          </motion.div>

          {/* A2. Antecedentes (queda debajo y ocupa ancho completo) */}
          <motion.div 
             initial={{ y: 10, opacity: 0 }}
             animate={{ y: 0, opacity: 1 }}
             transition={{ delay: 0.15 }}
             className="bg-amber-50/60 border border-amber-200 rounded-2xl p-3 shadow-sm flex flex-col justify-between"
          >
             <div>
                <h4 className="font-bold text-amber-800 flex items-center gap-2 mb-2 text-base">
                    <Paperclip className="w-5 h-5"/> Archivos pre-humanaClinic
                </h4>
                {patient.historyFiles && patient.historyFiles.length > 0 && (
                    <div className="mb-4">
                        <div className="flex flex-wrap gap-2 mb-2">
                            <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-1 rounded-full flex items-center gap-1">
                                <Paperclip className="w-3 h-3"/> {patient.historyFiles.length} Archivos Adjuntos
                            </span>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            {patient.historyFiles
                              .slice()
                              .sort((a, b) => {
                                  const ak = (a.name || '').toLowerCase();
                                  const bk = (b.name || '').toLowerCase();
                                  const aIsFicha = /ficha|presoft|presoftware|historia/i.test(ak);
                                  const bIsFicha = /ficha|presoft|presoftware|historia/i.test(bk);
                                  if (aIsFicha && !bIsFicha) return -1;
                                  if (!aIsFicha && bIsFicha) return 1;
                                  return (b.uploadedAt || 0) - (a.uploadedAt || 0);
                              })
                              .map((file, idx) => (
                                <a 
                                  key={idx}
                                  href={file.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`group border rounded-xl p-3 flex items-center gap-2 bg-white hover:shadow transition ${
                                    /ficha|presoft|presoftware|historia/i.test((file.name || ''))
                                    ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-200 shadow-md'
                                    : 'border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="w-8 h-8 bg-brand-50 text-brand-600 rounded-lg flex items-center justify-center">
                                    {file.type.includes('image') ? <Image className="w-4 h-4"/> : <FileText className="w-4 h-4"/>}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-bold text-slate-700 truncate">{file.name}</p>
                                    <span className="text-[9px] text-slate-400">{formatFileDate(file.uploadedAt)}</span>
                                  </div>
                                  <ExternalLink className="w-3 h-3 text-slate-300" />
                                </a>
                              ))}
                        </div>
                    </div>
                )}
             </div>
             <button 
                type="button" 
                onClick={() => setShowHistoryModal(true)}
                className="self-start text-xs font-bold bg-white text-amber-700 px-4 py-2 rounded-lg border border-amber-200 hover:bg-amber-100 transition shadow-sm flex items-center gap-2 mt-4"
             >
                <FileText className="w-4 h-4" /> Ver Expediente Completo
             </button>
          </motion.div>
      </div>

      {/* --- PRIMER CUADRO: DATOS SUBJETIVOS Y OBJETIVOS + DIAGNÓSTICO (donde escribe el médico) --- */}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }}
        className="w-full bg-white rounded-2xl border-2 border-brand-300 shadow-md p-5 md:p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="bg-brand-600 text-white p-2.5 rounded-xl">
            <Stethoscope className="w-6 h-6"/>
          </div>
          <h4 className="text-xl font-bold text-slate-800">Datos subjetivos y objetivos</h4>
        </div>

        <div className="space-y-5">
          <div>
            <label className="text-base font-bold text-slate-600 uppercase tracking-wide mb-2 block">
              Datos subjetivos y objetivos
            </label>
            <textarea
              id="field-clinicalSummary"
              rows={14}
              {...register('clinicalSummary', { required: "Los datos subjetivos y objetivos son obligatorios" })}
              className={`w-full bg-white border-2 rounded-xl text-lg md:text-xl leading-relaxed text-slate-900 focus:ring-2 focus:ring-brand-500 block p-5 placeholder-slate-400 shadow-sm transition-all resize-y min-h-[340px] ${errors.clinicalSummary ? 'border-red-400' : 'border-brand-300'}`}
              placeholder="Escriba aquí los datos subjetivos y objetivos: cuadro clínico detallado, síntomas observados y hallazgos..."
            />
            {errors.clinicalSummary && <span className="text-red-500 text-sm font-semibold mt-1 block">{errors.clinicalSummary.message as string}</span>}
          </div>

          <div className="border-t border-slate-200 pt-5">
            <label className="text-base font-bold text-slate-600 uppercase tracking-wide mb-2 block">
              Diagnóstico
            </label>
            <textarea
              id="field-diagnosis"
              rows={8}
              {...register('diagnosis', { required: "El diagnóstico es obligatorio" })}
              className={`w-full bg-white border-2 rounded-xl text-lg md:text-xl leading-relaxed text-slate-900 focus:ring-2 focus:ring-brand-500 block p-5 placeholder-slate-400 shadow-sm transition-all resize-y min-h-[200px] ${errors.diagnosis ? 'border-red-400' : 'border-brand-300'}`}
              placeholder="Escriba el diagnóstico principal de la consulta..."
            />
            {errors.diagnosis && <span className="text-red-500 text-sm font-semibold mt-1 block">{errors.diagnosis.message as string}</span>}
          </div>

          <div className="border-t border-slate-200 pt-5">
            <label className="text-base font-bold text-slate-600 uppercase tracking-wide mb-2 block">
              Plan de estudio y tratamiento
            </label>
            <textarea
              id="field-studyAndTreatmentPlan"
              rows={8}
              {...register('studyAndTreatmentPlan', { required: "El plan de estudio y tratamiento es obligatorio" })}
              className={`w-full bg-white border-2 rounded-xl text-lg md:text-xl leading-relaxed text-slate-900 focus:ring-2 focus:ring-brand-500 block p-5 placeholder-slate-400 shadow-sm transition-all resize-y min-h-[200px] ${errors.studyAndTreatmentPlan ? 'border-red-400' : 'border-brand-300'}`}
              placeholder="Escriba el plan de estudio y tratamiento indicado al paciente..."
            />
            {errors.studyAndTreatmentPlan && <span className="text-red-500 text-sm font-semibold mt-1 block">{errors.studyAndTreatmentPlan.message as string}</span>}
          </div>
        </div>
      </motion.div>

      <hr className="border-slate-200" />

      {/* --- MODAL 1: ANTECEDENTES Y ARCHIVOS --- */}
      {showHistoryModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col">
                  <div className="bg-amber-50 px-6 py-4 border-b border-amber-100 flex justify-between items-center rounded-t-2xl">
                      <h3 className="font-bold text-amber-900 text-lg flex items-center gap-2"><History className="w-5 h-5"/> Expediente Clínico</h3>
                      <button onClick={() => setShowHistoryModal(false)} className="p-2 bg-white rounded-full text-amber-800/60 hover:text-red-500 hover:bg-red-50 transition border border-amber-100"><X className="w-5 h-5" /></button>
                  </div>
                  
                  <div className="p-6 overflow-y-auto custom-scrollbar space-y-6">
                      <div>
                          <label className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-3 block">Antecedentes Registrados</label>
                          {medicalHistoryEntries.length === 0 ? (
                              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 text-sm leading-relaxed">
                                  No hay antecedentes registrados.
                              </div>
                          ) : (
                              <div className="space-y-4">
                                  {medicalHistoryEntries.map(entry => (
                                      <div key={entry.id} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                                          {entry.headerLine && (
                                              <div className="bg-brand-900 px-4 py-2.5 flex items-center justify-between">
                                                  <div className="flex items-center gap-2">
                                                      <User className="w-3.5 h-3.5 text-brand-200" />
                                                      <span className="text-xs font-bold text-white">{entry.nurseName || 'Enfermería'}</span>
                                                  </div>
                                                  <span className="text-[10px] text-brand-200 font-medium">{entry.nurseDate}</span>
                                              </div>
                                          )}
                                          <div className="p-4 space-y-3">
                                              {Object.keys(entry.parsedVitals).length > 0 && (
                                                  <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                                                      {vitalsConfig.map(vc => {
                                                          const val = entry.parsedVitals[vc.key];
                                                          if (!val) return null;
                                                          const Icon = vc.icon;
                                                          return (
                                                              <div key={vc.key} className={`${vc.bg} rounded-xl p-2 flex flex-col items-center gap-1 border border-slate-100`}>
                                                                  <Icon className={`w-3.5 h-3.5 ${vc.color}`} />
                                                                  <span className="text-[9px] font-bold text-slate-400 uppercase">{vc.label}</span>
                                                                  <span className="text-xs font-bold text-slate-800">{val} {vc.unit}</span>
                                                              </div>
                                                          );
                                                      })}
                                                  </div>
                                              )}
                                              {entry.obsLine && (
                                                  <div className="bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
                                                      <p className="text-[10px] font-bold text-amber-700 uppercase mb-0.5">Observaciones</p>
                                                      <p className="text-xs text-amber-900 leading-relaxed">{entry.obsLine.replace(/^observaciones:\s*/i, '')}</p>
                                                  </div>
                                              )}
                                              {entry.otherLines.length > 0 && (
                                                  <p className="text-xs text-slate-600 leading-relaxed">{entry.otherLines.join(' · ')}</p>
                                              )}
                                              {!entry.headerLine && !entry.vitalsLine && !entry.obsLine && entry.otherLines.length === 0 && entry.raw && (
                                                  <p className="text-xs text-slate-600">{entry.raw}</p>
                                              )}
                                          </div>
                                      </div>
                                  ))}
                              </div>
                          )}
                      </div>

                      <div>
                          <label className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-3 flex items-center gap-2">
                              <Paperclip className="w-4 h-4"/> Archivos Adjuntos (Laboratorios, Rayos X)
                          </label>
                          
                          {patient.historyFiles && patient.historyFiles.length > 0 ? (
                              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                  {patient.historyFiles.map((file, idx) => (
                                      <a 
                                        key={idx} 
                                        href={file.url} 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                        className="group border border-slate-200 rounded-xl p-4 flex flex-col items-center justify-center bg-white hover:bg-slate-50 transition hover:shadow-md cursor-pointer relative"
                                      >
                                          <div className="w-10 h-10 bg-brand-50 text-brand-600 rounded-full flex items-center justify-center mb-2 group-hover:scale-110 transition">
                                              {file.type.includes('image') ? <Image className="w-5 h-5"/> : <FileText className="w-5 h-5"/>}
                                          </div>
                                          <p className="text-xs font-bold text-slate-700 text-center line-clamp-2 w-full break-words">{file.name}</p>
                                          <span className="text-[9px] text-slate-400 mt-1">{formatFileDate(file.uploadedAt)}</span>
                                          <ExternalLink className="absolute top-2 right-2 w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition"/>
                                      </a>
                                  ))}
                              </div>
                          ) : (
                              <div className="border-2 border-dashed border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center text-slate-400 bg-slate-50/50">
                                  <div className="w-12 h-12 bg-white rounded-full shadow-sm flex items-center justify-center mb-2">
                                      <File className="w-6 h-6 text-slate-300"/>
                                  </div>
                                  <p className="text-sm font-medium">No hay archivos adjuntos</p>
                              </div>
                          )}
                      </div>
                  </div>
              </div>
          </div>
      )}

      {selectedHistoryDetail && selectedDetailConsultation && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4" onClick={() => setSelectedHistoryDetail(null)}>
          <div role="dialog" aria-modal="true" aria-label={`Detalle de ${selectedHistoryDetail.section === 'labs' ? 'laboratorios' : selectedHistoryDetail.section === 'prescription' ? 'receta' : selectedHistoryDetail.section === 'nurse_notes' ? 'notas de enfermería' : selectedHistoryDetail.section === 'studies' ? 'estudios' : 'referencias'} anteriores`} className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-2xl font-bold text-slate-900">{selectedHistoryDetail.section === 'labs' ? 'Laboratorios y exámenes' : selectedHistoryDetail.section === 'prescription' ? 'Receta médica' : selectedHistoryDetail.section === 'nurse_notes' ? 'Notas de enfermería' : selectedHistoryDetail.section === 'studies' ? 'Estudios de resonancia y EEG' : 'Referencias a especialistas'}</h3>
                <p className="text-sm text-slate-500">Consulta del {new Date(selectedDetailConsultation.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })} · {selectedDetailConsultation.doctorName || 'Médico sin nombre'}</p>
              </div>
              <button type="button" aria-label="Cerrar detalle" onClick={() => setSelectedHistoryDetail(null)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            {selectedHistoryDetail.section === 'prescription' && <div className="space-y-3">
              {!!selectedDetailConsultation.prescription?.length && <div className="overflow-x-auto rounded-xl border border-emerald-200"><table className="w-full min-w-[420px] text-left text-base md:text-lg"><thead className="bg-emerald-50"><tr><th className="p-3">Medicamento</th><th className="p-3">Cantidad</th><th className="p-3">Indicación</th></tr></thead><tbody>{selectedDetailConsultation.prescription.map((item, index) => <tr key={`${item.medId}-${index}`} className="border-t border-slate-100"><td className="p-3 font-semibold">{item.name}</td><td className="p-3">{item.quantity}</td><td className="p-3">{item.dosage}</td></tr>)}</tbody></table></div>}
              {selectedDetailConsultation.prescriptionNotes && <div className="rounded-xl bg-amber-50 p-3 text-base md:text-lg text-amber-900"><strong>Notas / cuidados:</strong> {selectedDetailConsultation.prescriptionNotes}</div>}
            </div>}
            {selectedHistoryDetail.section === 'labs' && <div className="space-y-4">
              {selectedDetailConsultation.referralNote && <p className="rounded-xl bg-sky-50 p-3 text-base md:text-lg text-sky-900"><strong>Nota del laboratorio:</strong> {selectedDetailConsultation.referralNote}</p>}
              {selectedDetailConsultation.referralGroups?.map((group, index) => <div key={group.id || index} className="rounded-xl border border-sky-200 p-3"><h4 className="mb-2 font-bold text-lg text-sky-900">{group.pathology}</h4>{group.note && <p className="mb-2 text-base text-slate-600">{group.note}</p>}<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{group.exams.map(name => renderExam(selectedDetailConsultation, name))}</div></div>)}
              {(() => {
                const otherNames = [...new Set([...getOptionalExams(selectedDetailConsultation), ...(selectedDetailConsultation.labResults || []).map(result => result.examName)])].filter(Boolean);
                const groupedNames = new Set((selectedDetailConsultation.referralGroups || []).flatMap(group => group.exams));
                const extras = otherNames.filter(name => !groupedNames.has(name));
                return extras.length > 0 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{extras.map(name => renderExam(selectedDetailConsultation, name))}</div>;
              })()}
            </div>}
            {selectedHistoryDetail.section === 'referrals' && <div className="space-y-2">{selectedDetailConsultation.specialtyReferrals?.map(referral => <div key={referral.id} className="rounded-xl border border-pink-200 bg-pink-50 p-3"><p className="font-bold text-lg text-pink-900">{referral.specialty}</p>{referral.note && <p className="mt-1 text-base md:text-lg text-pink-900">{referral.note}</p>}</div>)}</div>}
            {selectedHistoryDetail.section === 'studies' && (
              <StudyResultsList consultations={[selectedDetailConsultation]} />
            )}
            {selectedHistoryDetail.section === 'nurse_notes' && (
              <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 md:p-5">
                <div className="mb-2 flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-violet-700" />
                  <p className="font-bold text-violet-900">Notas de enfermería</p>
                </div>
                <p className="whitespace-pre-line text-lg md:text-xl leading-relaxed text-slate-800">
                  {selectedDetailConsultation.followUpText || 'Sin registro.'}
                </p>
              </div>
            )}
          </div>
        </div>, document.body
      )}
    </motion.div>
  );
};
