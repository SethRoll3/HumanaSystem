
import * as React from 'react';
import { useEffect, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { CheckCircle, Key, UserPlus, AlertCircle, AlertTriangle, FileText, Save, Loader2, FileKey, XCircle, Trash2, Lock, Eye, EyeOff, Stethoscope, Share2, Pencil, Check } from 'lucide-react';
import { toast } from 'sonner';
import { getSpecialties } from '../../services/inventoryService.ts';
import { Specialty, SpecialtyReferral, UserProfile } from '../../types.ts';
import { motion, AnimatePresence } from 'framer-motion';
import { arrayUnion, collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../../firebase/config.ts';
import { Consultation } from '../../types.ts';
import { getUnreadPriorLabExams } from '../../utils/priorLabReview';
// @ts-ignore
import forge from 'node-forge';

interface StepFinalizeProps {
    onFinish: (unreviewedLabKeys: string[]) => void;
    isSaving: boolean;
    onGoToStep?: (step: number, fieldId?: string) => void;
    currentUser: UserProfile;
    hasUnseenImportantNotices: boolean;
    requireFollowUp?: boolean;
    patientId: string;
    currentConsultationId: string;
}

export const StepFinalize: React.FC<StepFinalizeProps> = ({ onFinish, isSaving, currentUser, hasUnseenImportantNotices, requireFollowUp = false, onGoToStep, patientId, currentConsultationId }) => {
    const { register, watch, setValue } = useFormContext();

    // WATCH ALL FIELDS
    const diagnosis = watch('diagnosis');
    const prescription = watch('prescription');
    const prescriptionNotes = watch('prescriptionNotes');
    const referralGroups = watch('referralGroups');
    const otherExams = watch('otherExams');
    const referralNote = watch('referralNote');
    const nursingNotes = watch('followUpText');
    const followUpRequestText = watch('followUpRequestText');
    const resonanceOrders = watch('resonanceOrders') || [];
    const eegOrders = watch('eegOrders') || [];
    const importantNotices = watch('importantNotices');
    const currentSignature = watch('signature');
    const specialtyReferrals: SpecialtyReferral[] = watch('specialtyReferrals') || [];
    const isReadyToFinish = watch('isReadyToFinish');

    const [specialties, setSpecialties] = useState<Specialty[]>([]);
    const [selectedSpecialty, setSelectedSpecialty] = useState<string>('');
    const [editingReferralId, setEditingReferralId] = useState<string | null>(null);
    const [confirmedKeys, setConfirmedKeys] = useState<Set<string>>(new Set());
    const [priorConsultations, setPriorConsultations] = useState<Consultation[]>([]);
    const [reviewedLabExams, setReviewedLabExams] = useState<string[]>([]);
    const [currentConsultationDate, setCurrentConsultationDate] = useState<number | undefined>();
    const [labHistoryLoaded, setLabHistoryLoaded] = useState(false);
    const [labReviewLoaded, setLabReviewLoaded] = useState(false);
    const [labReviewError, setLabReviewError] = useState(false);
    const [reviewingLabKey, setReviewingLabKey] = useState<string | null>(null);
    const [confirmCloseWithUnreadLabs, setConfirmCloseWithUnreadLabs] = useState(false);
    const unreadLabExams = getUnreadPriorLabExams(priorConsultations, reviewedLabExams, currentConsultationDate);
    const unreadLabSignature = unreadLabExams.map(exam => exam.key).sort().join('|');

    useEffect(() => {
        setPriorConsultations([]);
        setReviewedLabExams([]);
        setCurrentConsultationDate(undefined);
        setLabHistoryLoaded(false);
        setLabReviewLoaded(false);
        setLabReviewError(false);
        const unsubscribeHistory = onSnapshot(query(collection(db, 'consultations'), where('patientId', '==', patientId)), snapshot => {
            setPriorConsultations(snapshot.docs.filter(item => item.id !== currentConsultationId).map(item => ({ id: item.id, ...item.data() } as Consultation)));
            setLabHistoryLoaded(true);
        }, error => { console.error('No se pudieron cargar laboratorios anteriores', error); setLabReviewError(true); });
        const unsubscribeCurrent = onSnapshot(doc(db, 'consultations', currentConsultationId), snapshot => {
            setReviewedLabExams((snapshot.data()?.reviewedLabExams as string[] | undefined) || []);
            setCurrentConsultationDate(Number(snapshot.data()?.date) || undefined);
            setLabReviewLoaded(true);
        }, error => { console.error('No se pudo cargar la revisión de laboratorios', error); setLabReviewError(true); });
        return () => { unsubscribeHistory(); unsubscribeCurrent(); };
    }, [patientId, currentConsultationId]);

    useEffect(() => { setConfirmCloseWithUnreadLabs(false); }, [unreadLabSignature]);

    const markPriorLabReviewed = async (key: string) => {
        setReviewingLabKey(key);
        try {
            await updateDoc(doc(db, 'consultations', currentConsultationId), { reviewedLabExams: arrayUnion(key) });
        } catch (error) {
            console.error('No se pudo marcar el resultado como revisado', error);
            toast.error('No se pudo guardar la revisión del examen.');
        } finally { setReviewingLabKey(null); }
    };
    const isFilled = (value?: string) => typeof value === 'string' && value.trim().length > 0;

    // Campos obligatorios del formulario (no confirmables — bloquean el cierre)
    const clinicalSummaryText = watch('clinicalSummary');
    const isClinicalSummaryMissing = !isFilled(clinicalSummaryText);
    const isDiagnosisMissing = !isFilled(diagnosis);
    const studyAndTreatmentPlanText = watch('studyAndTreatmentPlan');
    const isStudyAndTreatmentPlanMissing = !isFilled(studyAndTreatmentPlanText);
    const areResonanceOrdersComplete = resonanceOrders.length === 0 || resonanceOrders.every((order: any) => !!order.examName?.trim() && !!order.probableDiagnosis?.trim());
    const areEegOrdersComplete = eegOrders.length === 0 || eegOrders.every((order: any) => !!order.examName?.trim() && !!order.probableDiagnosis?.trim() && !!order.duration?.trim());
    const hasIncompleteOrders = (resonanceOrders.length > 0 && !areResonanceOrdersComplete) || (eegOrders.length > 0 && !areEegOrdersComplete);
    const isFollowUpMissing = requireFollowUp && !isFilled(followUpRequestText);

    // STATE PARA FIRMA P12
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [certPassword, setCertPassword] = useState('');
    const [showCertPassword, setShowCertPassword] = useState(false); // NEW: Toggle visibility
    const [isSigning, setIsSigning] = useState(false);

    const hasStoredCert = !!currentUser.digitalCertData;

    useEffect(() => {
        getSpecialties().then(setSpecialties);
    }, []);

    useEffect(() => {
        const missing = [];
        if (!diagnosis?.trim()) missing.push('diagnosis');
        const hasPrescriptionContent = (prescription && prescription.length > 0) || (prescriptionNotes && prescriptionNotes.trim().length > 0);
        if (!hasPrescriptionContent) missing.push('prescription');
        const hasLabs = (referralGroups?.length > 0) || (otherExams?.trim()) || (referralNote?.trim()) || resonanceOrders.length > 0 || eegOrders.length > 0;
        if (!hasLabs) missing.push('exams');
        if (!specialtyReferrals?.length) missing.push('referrals');
        if (!nursingNotes?.trim()) missing.push('nursing');

        const allConfirmed = missing.every(key => confirmedKeys.has(key));
        setValue('isReadyToFinish', allConfirmed);

        const omissionsMap: { [key: string]: boolean } = {};
        missing.forEach(key => { if (confirmedKeys.has(key)) omissionsMap[key] = true; });
        setValue('omittedFields', omissionsMap);
    }, [diagnosis, prescription, prescriptionNotes, referralGroups, otherExams, referralNote, resonanceOrders, eegOrders, nursingNotes, currentSignature, specialtyReferrals, confirmedKeys, setValue]);

    const handleConfirmToggle = (key: string) => {
        setConfirmedKeys(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    };

    const getMissingItems = () => {
        const items = [];
        if (!diagnosis?.trim()) items.push({ key: 'diagnosis', label: 'Sin resumen de consulta', step: 1, fieldId: 'field-diagnosis' });
        const hasPrescriptionContent = (prescription && prescription.length > 0) || (prescriptionNotes && prescriptionNotes.trim().length > 0);
        if (!hasPrescriptionContent) items.push({ key: 'prescription', label: 'Sin Receta / Tratamiento', step: 2, fieldId: 'field-prescription' });
        const hasLabs = (referralGroups?.length > 0) || (otherExams?.trim()) || (referralNote?.trim()) || resonanceOrders.length > 0 || eegOrders.length > 0;
        if (!hasLabs) items.push({ key: 'exams', label: 'Sin Solicitud de Laboratorios', step: 3, fieldId: 'field-exams' });
        if (!specialtyReferrals?.length) items.push({ key: 'referrals', label: 'Sin Referencia a Especialistas', step: 4, fieldId: 'field-referrals' });
        if (!nursingNotes?.trim()) items.push({ key: 'nursing', label: 'Sin Anotaciones para Enfermería', step: 4, fieldId: 'field-nursing' });
        return items;
    };

    const missingItems = getMissingItems();

    // 1. Iniciar proceso de firma
    const handleSignClick = () => {
        if (!hasStoredCert) {
            // Firma Manual
            if (currentSignature?.type === 'manual') {
                setValue('signature', null);
            } else {
                setValue('signature', { type: 'manual' });
                toast.info("Se dejará espacio para firma manual.");
            }
        } else {
            // Firma Digital -> Pedir Password
            if (currentSignature?.type === 'digital_p12') {
                setValue('signature', null); // Unsign
            } else {
                setCertPassword('');
                setShowCertPassword(false);
                setShowPasswordModal(true);
            }
        }
    };

    // 2. Verificar password y firmar
    const verifyAndSign = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSigning(true);
        try {
            // Descargar el P12 desde URL
            const response = await fetch(currentUser.digitalCertData!.fileUrl);
            const arrayBuffer = await response.arrayBuffer();
            const binaryString = new Uint8Array(arrayBuffer).reduce((data, byte) => data + String.fromCharCode(byte), '');

            // Decodificar con Forge
            const p12Asn1 = forge.asn1.fromDer(binaryString);
            // Intentar abrir con password ingresado (esto lanza error si falla)
            const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, certPassword);

            // Si pasamos aquí, el password es correcto.
            setValue('signature', {
                type: 'digital_p12',
                signerName: currentUser.digitalCertData!.issuedTo,
                signatureDate: Date.now(),
                certificateSerial: currentUser.digitalCertData!.serialNumber
            });

            toast.success("Documento Firmado Digitalmente Correctamente.");
            setShowPasswordModal(false);

        } catch (error) {
            console.error(error);
            toast.error("Contraseña incorrecta. No se pudo acceder a la firma.");
        } finally {
            setIsSigning(false);
        }
    };

    const updateReferralNote = (id: string, note: string) => {
        const updated = specialtyReferrals.map(ref => {
            if (ref.id === id) return { ...ref, note };
            return ref;
        });
        setValue('specialtyReferrals', updated);
    };

    return (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 text-slate-600 text-xs font-bold uppercase tracking-wider">
                    <Eye className="w-4 h-4" /> Código de colores:
                </div>
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200">
                        <Eye className="w-3 h-3" /> Amarillo
                    </span>
                    <span className="text-xs text-slate-600">Visible para el paciente (receta, PDF, recetas)</span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                        <Lock className="w-3 h-3" /> Azul
                    </span>
                    <span className="text-xs text-slate-600">Interno (no se muestra al paciente)</span>
                </div>
            </div>
            <div id="field-referrals" className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-4 text-slate-800 font-bold"><UserPlus className="w-5 h-5 text-brand-600" /><h4>Referencia a Especialistas</h4></div>
                <div className="flex flex-col sm:flex-row gap-2 mb-4">
                    <select className="flex-1 rounded-lg border-slate-300 p-2.5 text-sm bg-slate-50 focus:ring-2 focus:ring-brand-500 outline-none text-slate-700" value={selectedSpecialty} onChange={(e) => setSelectedSpecialty(e.target.value)}>
                        <option value="">-- Seleccionar Especialidad --</option>
                        {specialties.filter(s => !specialtyReferrals.some(r => r.specialty === s.name)).map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                    <button type="button" onClick={() => { if (selectedSpecialty) { const newId = `ref-${Date.now()}`; setValue('specialtyReferrals', [...specialtyReferrals, { id: newId, specialty: selectedSpecialty, note: '' }]); setSelectedSpecialty(''); setEditingReferralId(newId); } }} className="bg-brand-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-700 w-full sm:w-auto">Agregar</button>
                </div>
                {specialtyReferrals.length > 0 && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-4 py-2.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider w-10">#</th>
                                    <th className="px-4 py-2.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">Especialidad</th>
                                    <th className="px-4 py-2.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider w-20">Nota</th>
                                    <th className="px-4 py-2.5 text-right text-xs font-bold text-slate-500 uppercase tracking-wider w-24">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {specialtyReferrals.map((r, idx) => (
                                    <React.Fragment key={r.id}>
                                        <tr className="hover:bg-slate-50/50 transition-colors">
                                            <td className="px-4 py-3 text-slate-400 font-mono text-xs">{idx + 1}</td>
                                            <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                                <Stethoscope className="w-4 h-4 text-pink-500" />
                                                {r.specialty}
                                            </td>
                                            <td className="px-4 py-3">
                                                {r.note ? (
                                                    <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full truncate max-w-[120px] inline-block">{r.note.length > 20 ? r.note.slice(0, 20) + '...' : r.note}</span>
                                                ) : (
                                                    <span className="text-xs text-slate-300 italic">Sin nota</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button type="button" onClick={() => setEditingReferralId(editingReferralId === r.id ? null : r.id)} className={`p-1.5 rounded-lg transition-colors ${editingReferralId === r.id ? 'bg-brand-100 text-brand-700' : 'text-slate-400 hover:text-brand-600 hover:bg-brand-50'}`} title={editingReferralId === r.id ? 'Cerrar nota' : 'Editar nota'}>
                                                        {editingReferralId === r.id ? <Check className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
                                                    </button>
                                                    <button type="button" onClick={() => { setValue('specialtyReferrals', specialtyReferrals.filter(ref => ref.id !== r.id)); if (editingReferralId === r.id) setEditingReferralId(null); }} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors" title="Eliminar">
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                        {editingReferralId === r.id && (
                                            <tr>
                                                <td colSpan={4} className="px-4 py-3 bg-pink-50/50 border-t border-pink-100">
                                                    <textarea
                                                        placeholder={`Motivo de la referencia o nota para ${r.specialty}...`}
                                                        className="w-full text-sm bg-white border border-pink-200 rounded-lg p-3 focus:ring-2 focus:ring-pink-300 focus:border-pink-400 placeholder:text-pink-300 text-slate-700 resize-none"
                                                        rows={2}
                                                        value={r.note || ''}
                                                        onChange={(e) => updateReferralNote(r.id, e.target.value)}
                                                        autoFocus
                                                    />
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div id="field-nursing" className="bg-white rounded-xl border border-blue-200 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2 text-slate-800 font-bold">
                        <FileText className="w-5 h-5 text-blue-500" />
                        <h4>Anotaciones para Enfermería</h4>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 uppercase tracking-wider">
                        <Lock className="w-3 h-3" /> Interno (no se muestra al paciente)
                    </span>
                </div>
                <textarea
                    {...register('followUpText')}
                    rows={3}
                    placeholder="Instrucciones post-consulta..."
                    className="w-full text-sm bg-blue-50/50 border border-blue-200 rounded-lg p-3 focus:ring-2 focus:ring-blue-400 focus:border-transparent placeholder:text-blue-300 text-blue-900 resize-none"
                />
            </div>

            <div className="bg-white rounded-xl border border-blue-200 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2 text-slate-800 font-bold">
                        <AlertCircle className="w-5 h-5 text-blue-500" />
                        <h4>Avisos Importantes</h4>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 uppercase tracking-wider">
                        <Lock className="w-3 h-3" /> Interno (no se muestra al paciente)
                    </span>
                </div>
                <textarea
                    {...register('importantNotices')}
                    rows={3}
                    placeholder="Registrar alertas críticas, advertencias internas o recordatorios importantes..."
                    className="w-full text-sm bg-blue-50/50 border border-blue-200 rounded-lg p-3 focus:ring-2 focus:ring-blue-400 focus:border-transparent placeholder:text-blue-300 text-blue-900 resize-none"
                />
            </div>

            {/* SECCIÓN DE FIRMA */}
            <div className={`p-6 border-2 border-dashed rounded-xl text-center transition-colors ${currentSignature ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-200'}`}>
                {hasStoredCert ? (
                    <>
                        {currentSignature ? (
                            <div className="flex flex-col items-center">
                                <div className="bg-emerald-100 text-emerald-600 p-3 rounded-full mb-2">
                                    <FileKey className="w-8 h-8" />
                                </div>
                                <p className="text-sm font-bold text-emerald-700">Firmado Digitalmente</p>
                                <p className="text-xs text-emerald-600 mb-4">{currentUser.digitalCertData?.issuedTo}</p>
                                <button type="button" onClick={handleSignClick} className="px-6 py-2 rounded-lg font-bold bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 text-sm shadow-sm w-full md:w-auto">
                                    Deshacer Firma
                                </button>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center">
                                <div className="w-16 h-16 bg-brand-100 text-brand-600 rounded-full flex items-center justify-center mb-4">
                                    <FileKey className="w-8 h-8" />
                                </div>
                                <h4 className="text-lg font-bold text-slate-800 mb-1">Firma Digital Disponible</h4>
                                <p className="text-xs text-slate-500 mb-4">Certificado detectado. Se requiere contraseña.</p>
                                <button type="button" onClick={handleSignClick} className="px-6 py-2 rounded-lg font-bold bg-brand-600 text-white hover:bg-brand-700 shadow-lg text-sm w-full md:w-auto">
                                    Firmar con Certificado
                                </button>
                            </div>
                        )}
                    </>
                ) : (
                    <div className="flex flex-col items-center">
                        <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${currentSignature ? 'bg-slate-200 text-slate-500' : 'bg-amber-100 text-amber-600'}`}>
                            {currentSignature ? <CheckCircle className="w-8 h-8" /> : <XCircle className="w-8 h-8" />}
                        </div>
                        {currentSignature ? (
                            <>
                                <p className="text-xs font-bold text-slate-600 mb-4">Se dejará el espacio en blanco.</p>
                                <button type="button" onClick={handleSignClick} className="text-xs text-red-500 underline">Cancelar</button>
                            </>
                        ) : (
                            <>
                                <h4 className="text-lg font-bold text-slate-800 mb-1">Sin Certificado Digital</h4>
                                <p className="text-xs text-amber-600 font-medium mb-4 max-w-xs">Debe configurar su firma .p12 en Ajustes. Por ahora deberá firmar a mano.</p>
                                <button type="button" onClick={handleSignClick} className="px-6 py-2 rounded-lg font-bold bg-slate-800 text-white hover:bg-slate-900 shadow-lg text-sm w-full md:w-auto">
                                    Confirmar Firma Manual
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* MODAL PASSWORD P12 */}
            <AnimatePresence>
                {showPasswordModal && (
                    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-sm">
                            <div className="text-center mb-6">
                                <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3">
                                    <Lock className="w-6 h-6 text-slate-600" />
                                </div>
                                <h3 className="font-bold text-lg text-slate-800">Autenticar Firma</h3>
                                <p className="text-xs text-slate-500 mt-1">Ingrese la contraseña de su archivo .p12 para firmar este documento.</p>
                            </div>
                            <form onSubmit={verifyAndSign} className="space-y-4">
                                <div className="relative">
                                    <input
                                        autoFocus
                                        type={showCertPassword ? "text" : "password"}
                                        className="w-full p-4 pr-12 bg-white border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-brand-500 text-center font-bold tracking-widest text-slate-900 shadow-inner"
                                        placeholder="Contraseña"
                                        value={certPassword}
                                        onChange={e => setCertPassword(e.target.value)}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowCertPassword(!showCertPassword)}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-brand-600 transition-colors"
                                        tabIndex={-1}
                                    >
                                        {showCertPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                    </button>
                                </div>

                                <div className="flex gap-3 pt-2">
                                    <button type="button" onClick={() => setShowPasswordModal(false)} className="flex-1 py-3 text-sm font-bold text-slate-500 hover:bg-slate-100 rounded-xl">Cancelar</button>
                                    <button type="submit" disabled={!certPassword || isSigning} className="flex-1 py-3 text-sm font-bold bg-brand-600 text-white hover:bg-brand-700 rounded-xl flex justify-center items-center gap-2">
                                        {isSigning ? <Loader2 className="animate-spin w-4 h-4" /> : "Firmar"}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Tarea 4: Campos obligatorios faltantes — mostrar antes de las confirmaciones */}
            {(isClinicalSummaryMissing || isDiagnosisMissing || isStudyAndTreatmentPlanMissing || isFollowUpMissing || hasIncompleteOrders) && (
                <div className="bg-red-50 border-2 border-red-200 rounded-xl p-5">
                    <div className="flex items-center gap-2 text-red-800 mb-3 font-bold">
                        <AlertTriangle className="w-5 h-5" />
                        <h4>Campos obligatorios pendientes</h4>
                    </div>
                    <p className="text-xs text-red-600 mb-3">
                        Estos campos son obligatorios y deben completarse antes de poder finalizar la consulta.
                    </p>
                    <div className="space-y-2">
                        {isClinicalSummaryMissing && (
                            <button
                                type="button"
                                onClick={() => onGoToStep?.(1, 'field-clinicalSummary')}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white border-2 border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                            >
                                <span className="text-sm font-bold text-red-700">
                                    Falta: Datos subjetivos y objetivos
                                </span>
                                <span className="text-xs font-bold text-red-600 underline">Ir al campo →</span>
                            </button>
                        )}
                        {isDiagnosisMissing && (
                            <button
                                type="button"
                                onClick={() => onGoToStep?.(1, 'field-diagnosis')}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white border-2 border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                            >
                                <span className="text-sm font-bold text-red-700">
                                    Falta: Diagnóstico
                                </span>
                                <span className="text-xs font-bold text-red-600 underline">Ir al campo →</span>
                            </button>
                        )}
                        {isStudyAndTreatmentPlanMissing && (
                            <button
                                type="button"
                                onClick={() => onGoToStep?.(1, 'field-studyAndTreatmentPlan')}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white border-2 border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                            >
                                <span className="text-sm font-bold text-red-700">
                                    Falta: Plan de estudio y tratamiento
                                </span>
                                <span className="text-xs font-bold text-red-600 underline">Ir al campo →</span>
                            </button>
                        )}
                        {isFollowUpMissing && (
                            <button
                                type="button"
                                onClick={() => onGoToStep?.(2, 'follow-up-request-input')}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white border-2 border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                            >
                                <span className="text-sm font-bold text-red-700">
                                    Falta: Reconsulta / Indicaciones de seguimiento
                                </span>
                                <span className="text-xs font-bold text-red-600 underline">Ir al campo →</span>
                            </button>
                        )}
                        {hasIncompleteOrders && (
                            <button
                                type="button"
                                onClick={() => onGoToStep?.(3, 'field-exams')}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white border-2 border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                            >
                                <span className="text-sm font-bold text-red-700">
                                    Falta: Completar campos de órdenes (Resonancia / EEG)
                                </span>
                                <span className="text-xs font-bold text-red-600 underline">Ir al campo →</span>
                            </button>
                        )}
                    </div>
                </div>
            )}

            {(missingItems.length > 0 || unreadLabExams.length > 0) && (
                <div data-required-confirmations className="scroll-mt-4 bg-orange-50 border border-orange-200 rounded-xl p-6">
                    <div className="flex items-center gap-2 text-orange-800 mb-4 font-bold"><AlertCircle className="w-6 h-6" /><h4>Confirmaciones Requeridas</h4></div>
                    <div className="space-y-2">
                        {missingItems.map(item => (
                            <div key={item.key} className={`p-3 rounded-lg border flex items-center gap-3 transition ${confirmedKeys.has(item.key) ? 'bg-orange-100 border-orange-300' : 'bg-white border-orange-200'}`}>
                                <div
                                    onClick={() => handleConfirmToggle(item.key)}
                                    className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 cursor-pointer ${confirmedKeys.has(item.key) ? 'bg-orange-600 border-orange-600' : 'border-orange-300'}`}
                                >{confirmedKeys.has(item.key) && <CheckCircle className="w-3.5 h-3.5 text-white" />}</div>
                                <span
                                    onClick={() => handleConfirmToggle(item.key)}
                                    className="text-sm font-medium leading-tight flex-1 cursor-pointer"
                                >
                                    Confirmo: {item.label}
                                </span>
                                {/* R1-R3: Ir directo al módulo correspondiente con scroll al campo */}
                                {onGoToStep && (
                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); onGoToStep(item.step, item.fieldId); }}
                                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-orange-600 text-white hover:bg-orange-700 transition-colors flex items-center gap-1.5 shrink-0"
                                    >
                                        Ir al módulo →
                                    </button>
                                )}
                            </div>
                        ))}
                        {unreadLabExams.length > 0 && (
                            <div className="mt-4 space-y-3 rounded-xl border border-amber-300 bg-white p-4">
                                {!confirmCloseWithUnreadLabs ? (
                                    <>
                                        <p className="font-bold text-amber-900">Resultados anteriores sin marcar como revisados ({unreadLabExams.length})</p>
                                        <p className="text-sm text-amber-800">Abra cada resultado y marque su revisión. Si debe cerrar ahora, confirme expresamente que quedan pendientes.</p>
                                        {unreadLabExams.map(exam => {
                                            const consultation = priorConsultations.find(item => item.id === exam.consultationId);
                                            const files = (consultation?.labResults || []).filter(file => file.examName?.trim() === exam.name);
                                            return <div key={exam.key} className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                                                <p className="text-sm font-semibold text-slate-800">{exam.name} · consulta del {new Date(exam.consultationDate).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })}</p>
                                                <div className="flex flex-wrap gap-3">{files.map((file, index) => <a key={`${file.url}-${index}`} href={file.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-sky-800 underline break-all">Ver resultado: {file.name}</a>)}</div>
                                                <button type="button" disabled={reviewingLabKey === exam.key} onClick={() => markPriorLabReviewed(exam.key)} className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-sm font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50">Marcar como revisado</button>
                                            </div>;
                                        })}
                                    </>
                                ) : (
                                    <div className="flex items-center gap-2 text-emerald-700">
                                        <CheckCircle className="w-5 h-5" />
                                        <p className="text-sm font-semibold">Confirmado: los {unreadLabExams.length} resultados pendientes quedarán registrados como no revisados.</p>
                                    </div>
                                )}
                                <label className="flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm font-semibold text-orange-900">
                                    <input type="checkbox" checked={confirmCloseWithUnreadLabs} onChange={event => setConfirmCloseWithUnreadLabs(event.target.checked)} className="mt-1" />
                                    Confirmo que cerraré esta consulta con estos resultados aún sin revisar. Permanecerán registrados como pendientes.
                                </label>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className="pt-8 border-t flex flex-col items-center">
                <button
                    type="button"
                    onClick={() => onFinish(unreadLabExams.map(exam => exam.key))}
                    disabled={!isReadyToFinish || isSaving || hasUnseenImportantNotices || isFollowUpMissing || hasIncompleteOrders || !labHistoryLoaded || !labReviewLoaded || labReviewError || (unreadLabExams.length > 0 && !confirmCloseWithUnreadLabs)}
                    className="w-full max-w-md py-4 bg-slate-900 text-white rounded-2xl font-bold text-xl shadow-2xl hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed flex justify-center items-center gap-3 transition-all transform active:scale-95"
                >
                    {isSaving ? <Loader2 className="animate-spin w-6 h-6" /> : <Save className="w-6 h-6" />}
                    Finalizar Consulta
                </button>
                {!isReadyToFinish && <p className="mt-3 text-orange-600 font-bold text-xs animate-pulse">Confirmar omisiones para finalizar.</p>}
                {labReviewError && <p role="alert" className="mt-3 text-sm font-bold text-red-700">No se pudo comprobar la revisión de laboratorios. Vuelva a abrir el cierre de consulta.</p>}
                {(!labHistoryLoaded || !labReviewLoaded) && !labReviewError && <p role="status" className="mt-3 text-sm text-slate-600">Comprobando laboratorios anteriores…</p>}

                {/* Q1: Campos faltantes con navegación directa */}
                {(isFollowUpMissing || hasIncompleteOrders || hasUnseenImportantNotices) && (
                    <div className="mt-3 w-full max-w-md bg-red-50 border-2 border-red-200 rounded-xl p-3">
                        <p className="text-xs font-bold text-red-700 uppercase tracking-widest mb-2">
                            Campos pendientes para cerrar la consulta:
                        </p>
                        <div className="space-y-1.5">
                            {isFollowUpMissing && (
                                <button
                                    type="button"
                                    onClick={() => onGoToStep?.(2)}
                                    className="w-full flex items-center justify-between px-3 py-2 bg-white border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                                >
                                    <span className="text-xs font-bold text-red-700">Falta: Reconsulta / Indicaciones</span>
                                    {onGoToStep && <span className="text-[10px] font-bold text-red-600 underline">Ir a Receta →</span>}
                                </button>
                            )}
                            {hasIncompleteOrders && (
                                <button
                                    type="button"
                                    onClick={() => onGoToStep?.(3)}
                                    className="w-full flex items-center justify-between px-3 py-2 bg-white border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                                >
                                    <span className="text-xs font-bold text-red-700">Falta: Completar campos de órdenes (Resonancia/EEG)</span>
                                    {onGoToStep && <span className="text-[10px] font-bold text-red-600 underline">Ir a Exámenes →</span>}
                                </button>
                            )}
                            {hasUnseenImportantNotices && (
                                <div className="w-full flex items-center px-3 py-2 bg-white border border-red-200 rounded-lg">
                                    <span className="text-xs font-bold text-red-700">Falta: Revisar los avisos importantes (en la cabecera)</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
};
