import * as React from 'react';
import { useState, useEffect, useRef } from 'react';
import { useFormContext, useFieldArray } from 'react-hook-form';
import { Search, Plus, Trash2, Pill, ExternalLink, StickyNote, Filter, FileText, AlertTriangle, Microscope, Sparkles, Eye, Lock, Copy, X, History, Loader2, CheckCircle2 } from 'lucide-react';
import { getAllMedicines, saveExternalMedicine, getPathologies } from '../../services/inventoryService.ts';
import { parsePrescriptionWithAI, analyzeExternalMedicine, analyzeFollowUpIntent, geminiClassifyDiagnosis } from '../../services/geminiService.ts';
import { normalizeText } from '../../services/pharmacySalesService.ts';
import { suggestPathology } from '../../services/pathologySuggestion.ts';
import { suggestProfileForPathology } from '../../data/diagnosticProfiles.ts';
import { Medicine, UserProfile, Pathology, PrescriptionGroup, PrescriptionItem, Patient, Consultation } from '../../types.ts';
import { collection, doc, getDoc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config.ts';
import { findLatestPriorPrescription } from '../../utils/prescriptionTreatment.ts';
import { getCurrentReportedMedications } from '../../utils/reportedMedications.ts';
import { logAuditAction } from '../../services/auditService.ts';
import { PrescriptionPreviewModal } from './PrescriptionPreviewModal.tsx';
import { buildPrescriptionPreviewData } from '../../utils/prescriptionPreview.ts';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';

interface StepPrescriptionProps {
    currentUser: UserProfile;
    patientId?: string;
    currentConsultationId?: string;
    referenceDate?: number;
    compact?: boolean;
    consultationType?: 'Nueva' | 'Reconsulta';
}

const COMMON_MOLECULES = ['Paracetamol', 'Ibuprofeno', 'Acetaminofen', 'Aspirina', 'Diclofenaco', 'Omeprazol'];
type SearchMode = 'all' | 'molecule';
type MatchType = 'molecule' | 'name' | 'brand';

// --- CLASIFICACIÓN DE EPILEPSIA (se activa cuando el diagnóstico médico es epilepsia) ---
const EPILEPSY_TYPES = [
  'Epilepsia focal',
  'Epilepsia generalizada',
  'Epilepsia combinada generalizada y focal',
  'Epilepsia de tipo desconocido',
];

const EPILEPSY_ETIOLOGIES = [
  'Estructural',
  'Genética',
  'Infecciosa',
  'Metabólica',
  'Inmunológica',
  'Desconocida',
];

const NOT_ASSIGNABLE = 'No asignable';

const EPILEPSY_CRISIS_TYPES = [
  'Focal con conciencia preservada',
  'Focal con conciencia alterada',
  'Focal a bilateral tónico-clónica',
  'Crisis de ausencia',
  'Crisis generalizada tónico-clónica',
  'Mioclónicas',
  'Tónicas',
  'Atónicas',
  'Clónicas',
  'Mioclónico-atónicas',
  'Espasmos epilépticos',
  'Mioclonías negativas',
  'Crisis desconocidas',
];

export function getMatchType(med: Medicine, term: string): MatchType | null {
    if (!term.trim()) return null;
    const lower = normalizeText(term);
    if (med.activeIngredient && normalizeText(med.activeIngredient).includes(lower)) return 'molecule';
    if (normalizeText(med.name).includes(lower)) return 'name';
    if (med.brandName && normalizeText(med.brandName).includes(lower)) return 'brand';
    return null;
}

export function highlightMatch(text: string, term: string): React.ReactNode {
    if (!term.trim() || !text) return text;
    const lower = normalizeText(term);
    const lowerText = normalizeText(text);
    const idx = lowerText.indexOf(lower);
    if (idx === -1) return text;
    let origIdx = 0;
    let normIdx = 0;
    while (normIdx < idx && origIdx < text.length) {
        const ch = text[origIdx];
        if (/\s/.test(ch)) { origIdx++; continue; }
        const normalized = normalizeText(ch);
        if (normalized.length > 0) normIdx++;
        origIdx++;
    }
    const matchedStart = Math.max(0, origIdx - 1);
    const before = text.substring(0, matchedStart);
    const matched = text.substring(matchedStart, matchedStart + term.length);
    const after = text.substring(matchedStart + term.length);
    return (<>{before}<mark className="bg-yellow-200 text-slate-900 px-0.5 rounded font-bold">{matched}</mark>{after}</>);
}

export const StepPrescription: React.FC<StepPrescriptionProps> = ({ currentUser, patientId, currentConsultationId, referenceDate, consultationType }) => {
    const { register, control, setValue, watch, setFocus, getValues, formState: { errors } } = useFormContext();
    const { fields: groupFields, append: appendGroup, remove: removeGroup } = useFieldArray({
        control,
        name: "prescriptionGroups"
    });

    const [searchTerm, setSearchTerm] = useState('');
    const [allMedicines, setAllMedicines] = useState<Medicine[]>([]);
    const [searchResults, setSearchResults] = useState<Medicine[]>([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const [filterSource, setFilterSource] = useState<'all' | 'external' | 'inventory'>('all');
    const [searchMode, setSearchMode] = useState<SearchMode>('all');
    const [loading, setLoading] = useState(true);
    const [activeGroupIndex, setActiveGroupIndex] = useState<number>(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const dropdownPanelRef = useRef<HTMLUListElement>(null);
    const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
    const [followUpTouched, setFollowUpTouched] = useState(false);
    const [pathologies, setPathologies] = useState<Pathology[]>([]);
    const [suggestedPathology, setSuggestedPathology] = useState<Pathology | null>(null);
    const [showEpilepsyModal, setShowEpilepsyModal] = useState(false);
    const [epilepsyType, setEpilepsyType] = useState('');
    const [epilepsyEtiologies, setEpilepsyEtiologies] = useState<string[]>([]);
    const [epilepsyCrisisTypes, setEpilepsyCrisisTypes] = useState<string[]>([]);
    const [epilepsyDetected, setEpilepsyDetected] = useState(false);
    const [previousPrescription, setPreviousPrescription] = useState<{ consultationId: string; date: number; items: PrescriptionItem[] } | null>(null);
    const [loadingPreviousPrescription, setLoadingPreviousPrescription] = useState(false);
    const [reportedPatient, setReportedPatient] = useState<Patient | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const previewUrlRef = useRef<string | null>(null);
    const previewRequestRef = useRef(0);
    // Tratamiento anterior: controlar que solo se puede presionar una vez por medicamento
    const [keptTreatmentKeys, setKeptTreatmentKeys] = useState<Set<string>>(new Set());
    // Ref para hacer scroll a los medicamentos al aplicar tratamiento anterior
    const prescriptionGroupsRef = useRef<HTMLDivElement>(null);
    const [reportedMedicationsError, setReportedMedicationsError] = useState(false);
    const currentReportedMedications = reportedPatient ? getCurrentReportedMedications(reportedPatient) : [];
    const followUpRequestText = watch('followUpRequestText');
    const followUpEstimatedDate = watch('followUpEstimatedDate');
    const followUpDays = watch('followUpDays');
    const diagnosis = watch('diagnosis');
    const noPrescriptionReasonText = watch('noPrescriptionReasonText');

    useEffect(() => {
        setReportedPatient(null);
        setReportedMedicationsError(false);
        if (!patientId) return;
        return onSnapshot(doc(db, 'patients', patientId), snapshot => {
            setReportedPatient(snapshot.exists() ? { id: snapshot.id, ...(snapshot.data() as Omit<Patient, 'id'>) } : null);
        }, error => {
            console.error('No se pudieron cargar medicamentos referidos', error);
            setReportedMedicationsError(true);
        });
    }, [patientId]);

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            const res = await getAllMedicines();
            setAllMedicines(res);
            setSearchResults(res);
            setLoading(false);
            try { const paths = await getPathologies(); setPathologies(paths); } catch (e) { console.error(e); }
        };
        load();
    }, []);

    useEffect(() => {
        let cancelled = false;
        const loadPreviousPrescription = async () => {
            if (!patientId) {
                setPreviousPrescription(null);
                return;
            }
            setLoadingPreviousPrescription(true);
            try {
                const snapshot = await getDocs(query(
                    collection(db, 'consultations'),
                    where('patientId', '==', patientId)
                ));
                const source = findLatestPriorPrescription(
                    snapshot.docs.map(item => ({ id: item.id, ...(item.data() as any) })),
                    currentConsultationId,
                    referenceDate,
                );
                if (!cancelled) {
                    setPreviousPrescription(source);
                }
            } catch (error) {
                console.error('Error loading latest prescribed treatment:', error);
                if (!cancelled) setPreviousPrescription(null);
            } finally {
                if (!cancelled) setLoadingPreviousPrescription(false);
            }
        };
        void loadPreviousPrescription();
        return () => { cancelled = true; };
    }, [patientId, currentConsultationId, referenceDate]);

    // Detectar epilepsia en el DIAGNÓSTICO MÉDICO (no en el resumen de consulta)
    useEffect(() => {
        if (!diagnosis || !diagnosis.trim() || epilepsyDetected) return;
        const lower = diagnosis.toLowerCase();
        if (lower.includes('epilepsia') || lower.includes('epileps') || lower.includes('convuls')) {
            setEpilepsyDetected(true);
            setShowEpilepsyModal(true);
            return;
        }
        const detect = async () => {
            const result = await geminiClassifyDiagnosis(diagnosis);
            if (result?.categoria === 'Epilepsia') {
                setEpilepsyDetected(true);
                setShowEpilepsyModal(true);
            }
        };
        const timer = setTimeout(detect, 800);
        return () => clearTimeout(timer);
    }, [diagnosis, epilepsyDetected]);

    useEffect(() => {
        if (!diagnosis || !diagnosis.trim() || pathologies.length === 0) {
            setSuggestedPathology(null);
            setValue('autoSuggestedPathology', null, { shouldDirty: false });
            setValue('autoSuggestedProfile', undefined, { shouldDirty: false });
            setValue('detectedPathology', undefined, { shouldDirty: false });
            return;
        }
        const handle = setTimeout(async () => {
            const suggested = await suggestPathology(diagnosis, pathologies);
            setSuggestedPathology(suggested);
            setValue('autoSuggestedPathology', suggested?.name ?? null, { shouldDirty: false });
            if (suggested) {
                const profileId = suggestProfileForPathology(suggested.name);
                setValue('autoSuggestedProfile', profileId, { shouldDirty: false });
                setValue('detectedPathology', suggested.name, { shouldDirty: false });
            } else {
                setValue('autoSuggestedProfile', undefined, { shouldDirty: false });
                setValue('detectedPathology', undefined, { shouldDirty: false });
            }
        }, 800);
        return () => clearTimeout(handle);
    }, [diagnosis, pathologies]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            const container = containerRef.current;
            const dropdown = dropdownPanelRef.current;
            if (e.target instanceof Node && container && container.contains(e.target)) return;
            if (e.target instanceof Node && dropdown && dropdown.contains(e.target)) return;
            if (e.target instanceof Node) setShowDropdown(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const performLocalSearch = (term: string, source: 'all' | 'external' | 'inventory', mode: SearchMode = searchMode) => {
        let filtered = allMedicines;
        if (source === 'external') filtered = filtered.filter(m => m.isExternal);
        else if (source === 'inventory') filtered = filtered.filter(m => !m.isExternal);
        if (term.trim()) {
            const lower = normalizeText(term);
            if (mode === 'molecule') {
                filtered = filtered.filter(m => m.activeIngredient && normalizeText(m.activeIngredient).includes(lower));
            } else {
                filtered = filtered.filter(m =>
                    normalizeText(m.name).includes(lower) ||
                    (m.brandName && normalizeText(m.brandName).includes(lower)) ||
                    (m.activeIngredient && normalizeText(m.activeIngredient).includes(lower))
                );
            }
        }
        setSearchResults(filtered);
        setShowDropdown(true);
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setSearchTerm(val);
        performLocalSearch(val, filterSource, searchMode);
    };

    const handleSourceChange = (source: 'all' | 'external' | 'inventory') => {
        setFilterSource(source);
        performLocalSearch(searchTerm, source, searchMode);
    };

    const handleSearchModeChange = (mode: SearchMode) => {
        setSearchMode(mode);
        performLocalSearch(searchTerm, filterSource, mode);
    };

    const handleQuickPickMolecule = (mol: string) => {
        setSearchTerm(mol);
        setSearchMode('molecule');
        performLocalSearch(mol, filterSource, 'molecule');
    };

    const handleFocus = () => {
        performLocalSearch(searchTerm, filterSource, searchMode);
        const input = searchInputRef.current;
        if (input) {
            input.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setTimeout(() => updateDropdownPosition(), 220);
        }
    };

    const updateDropdownPosition = () => {
        const input = searchInputRef.current;
        if (!input) return;
        const rect = input.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const margin = 14;
        const isMobile = viewportWidth < 768;
        const sideGap = 12;
        const availableSpaceLeft = rect.left - margin - sideGap;
        const width = isMobile ? Math.max(300, viewportWidth - margin * 2) : Math.max(250, Math.min(350, availableSpaceLeft));
        const desiredLeft = isMobile ? margin : rect.left - width - sideGap;
        const maxLeft = Math.max(margin, viewportWidth - width - margin);
        const left = Math.max(margin, Math.min(desiredLeft, maxLeft));
        const desiredTop = isMobile ? rect.bottom + 8 : rect.top;
        const maxHeightByViewport = Math.max(260, Math.min(560, Math.floor(viewportHeight * 0.62)));
        const panelHeight = Math.max(260, maxHeightByViewport);
        const maxTop = Math.max(margin, viewportHeight - panelHeight - margin);
        const top = Math.max(margin, Math.min(desiredTop, maxTop));
        setDropdownStyle({ top, left, width, height: panelHeight, maxHeight: panelHeight });
    };

    useEffect(() => {
        if (!showDropdown) return;
        updateDropdownPosition();
        const onReposition = () => updateDropdownPosition();
        window.addEventListener('resize', onReposition);
        window.addEventListener('scroll', onReposition, true);
        return () => { window.removeEventListener('resize', onReposition); window.removeEventListener('scroll', onReposition, true); };
    }, [showDropdown, searchTerm, filterSource]);

    const addMedicineToGroup = (med: Medicine, groupIndex: number) => {
        const currentGroups = watch('prescriptionGroups') || [];
        const group = currentGroups[groupIndex];
        if (!group) return;
        const newItems = [...(group.items || []), {
            medId: med.id, name: med.name, quantity: 1, dosage: '', duration_days: '',
            isExternal: med.isExternal || false, units_per_box: med.units_per_box || 1, presentation: med.presentation
        }];
        setValue(`prescriptionGroups.${groupIndex}.items`, newItems, { shouldDirty: true });
        setSearchTerm('');
        setShowDropdown(false);
    };

    const keepPreviousTreatment = (previousItem: PrescriptionItem) => {
        const itemKey = previousItem.medId || normalizeText(previousItem.name);
        // Solo se puede presionar una vez por medicamento
        if (keptTreatmentKeys.has(itemKey)) return;

        const currentGroups = (watch('prescriptionGroups') || []) as PrescriptionGroup[];
        if (currentGroups.length === 0) {
            toast.error('Agregue una receta antes de mantener el tratamiento.');
            return;
        }
        const normalizedName = normalizeText(previousItem.name);
        let foundGroup = -1;
        let foundItem = -1;
        currentGroups.forEach((group, groupIndex) => {
            const itemIndex = (group.items || []).findIndex(item =>
                (previousItem.medId && item.medId === previousItem.medId) || normalizeText(item.name) === normalizedName
            );
            if (itemIndex >= 0 && foundItem < 0) {
                foundGroup = groupIndex;
                foundItem = itemIndex;
            }
        });
        const previousDosage = previousItem.dosage || '';
        const markedItem: PrescriptionItem = {
            ...previousItem,
            quantity: previousItem.quantity || 1,
            duration_days: previousItem.duration_days || '',
            dosage: previousDosage,
            treatmentDecision: 'maintained',
            previousDosage,
            previousPrescriptionDate: previousPrescription?.date,
        };
        if (foundGroup >= 0 && foundItem >= 0) {
            setValue(`prescriptionGroups.${foundGroup}.items.${foundItem}`, markedItem, { shouldDirty: true });
        } else {
            const targetGroup = Math.min(activeGroupIndex, currentGroups.length - 1);
            setValue(`prescriptionGroups.${targetGroup}.items`, [...(currentGroups[targetGroup].items || []), markedItem], { shouldDirty: true });
        }

        // Marcar como usado y hacer scroll a los medicamentos
        setKeptTreatmentKeys(prev => new Set(prev).add(itemKey));
        setTimeout(() => {
            prescriptionGroupsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);

        toast.success(`${previousItem.name}: se mantendrá la dosis de la última receta.`);
    };

    const addManualExternal = async () => {
        if (!searchTerm) return;
        const medName = searchTerm;
        const normalizedSearch = normalizeText(medName);
        const existingInSearch = searchResults.find(r => normalizeText(r.name) === normalizedSearch);
        if (existingInSearch) { addMedicineToGroup(existingInSearch, activeGroupIndex); return; }
        setSearchTerm('');
        setShowDropdown(false);
        const currentGroups = watch('prescriptionGroups') || [];
        const group = currentGroups[activeGroupIndex];
        if (!group) return;
        const newItems = [...(group.items || []), {
            medId: `ext-${Date.now()}`, name: medName, quantity: 1, dosage: '', duration_days: '',
            isExternal: true, units_per_box: 1, presentation: 'Externo'
        }];
        setValue(`prescriptionGroups.${activeGroupIndex}.items`, newItems, { shouldDirty: true });
        try {
            const aiAnalysis = await analyzeExternalMedicine(medName);
            await saveExternalMedicine(medName, aiAnalysis);
            const updatedMeds = await getAllMedicines();
            setAllMedicines(updatedMeds);
            await logAuditAction(currentUser.email, "REGISTRO_MEDICAMENTO_EXTERNO", `Nuevo medicamento registrado manualmente: ${medName}`);
        } catch (e) { console.error("Error saving external:", e); }
    };

    const handleCalculateRow = async (groupIndex: number, itemIndex: number) => {
        const rowData = watch(`prescriptionGroups.${groupIndex}.items.${itemIndex}`);
        if (!rowData?.dosage) return;
        const unitsPerBox = rowData.units_per_box || 0;
        try {
            const result = await parsePrescriptionWithAI(rowData.name, rowData.dosage, unitsPerBox);
            if (result) {
                setValue(`prescriptionGroups.${groupIndex}.items.${itemIndex}.quantity`, result.quantity);
                setValue(`prescriptionGroups.${groupIndex}.items.${itemIndex}.duration_days`, result.duration);
            }
        } catch (e) { /* Fallback handled in service */ }
    };

    const removeItemFromGroup = (groupIndex: number, itemIndex: number) => {
        const currentGroups = watch('prescriptionGroups') || [];
        const group = currentGroups[groupIndex];
        if (!group?.items) return;
        const newItems = group.items.filter((_: any, i: number) => i !== itemIndex);
        setValue(`prescriptionGroups.${groupIndex}.items`, newItems, { shouldDirty: true });
    };

    const addNewGroup = () => {
        const currentGroups = watch('prescriptionGroups') || [];
        appendGroup({
            id: `group-${Date.now()}`,
            title: `Receta ${currentGroups.length + 1}`,
            items: [],
            notes: ''
        });
    };

    useEffect(() => () => {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    }, []);

    const closePrescriptionPreview = () => {
        previewRequestRef.current += 1;
        setPreviewOpen(false);
        setPreviewLoading(false);
        setPreviewError(null);
        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
            previewUrlRef.current = null;
        }
        setPreviewUrl(null);
    };

    const openPrescriptionPreview = async () => {
        if (!reportedPatient) return;
        const requestId = ++previewRequestRef.current;
        setPreviewOpen(true);
        setPreviewLoading(true);
        setPreviewError(null);
        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
            previewUrlRef.current = null;
        }
        setPreviewUrl(null);

        try {
            let savedConsultation: Partial<Consultation> | null = null;
            if (currentConsultationId) {
                const snapshot = await getDoc(doc(db, 'consultations', currentConsultationId));
                if (snapshot.exists()) {
                    savedConsultation = snapshot.data() as Partial<Consultation>;
                }
            }
            if (requestId !== previewRequestRef.current) return;

            const values = getValues();
            const { consultation, doctor } = buildPrescriptionPreviewData({
                formValues: {
                    prescriptionGroups: (values.prescriptionGroups || []) as PrescriptionGroup[],
                    prescriptionNotes: values.prescriptionNotes,
                    followUpDays: values.followUpDays,
                    followUpEstimatedDate: values.followUpEstimatedDate,
                    followUpRequired: values.followUpRequired,
                    signature: values.signature,
                },
                savedConsultation,
                patient: reportedPatient,
                doctor: currentUser,
                currentConsultationId,
                referenceDate,
                consultationType,
            });

            const { generatePrescriptionPDF } = await import('../../services/pdfService');
            const url = await generatePrescriptionPDF(consultation, reportedPatient, doctor, 'blob');
            if (requestId !== previewRequestRef.current) {
                if (url) URL.revokeObjectURL(url);
                return;
            }
            if (!url) throw new Error('No se pudo generar el PDF de la receta.');
            previewUrlRef.current = url;
            setPreviewUrl(url);
        } catch (error) {
            if (requestId !== previewRequestRef.current) return;
            console.error('Error generando la vista previa de la receta', error);
            setPreviewError('No se pudo generar la vista previa. Verifica tu conexión e inténtalo de nuevo.');
        } finally {
            if (requestId === previewRequestRef.current) setPreviewLoading(false);
        }
    };

    const handleFollowUpBlur = async (value: string) => {
        const trimmed = value.trim();
        if (!trimmed) {
            setValue('followUpRequired', false); setValue('followUpDays', undefined); setValue('followUpEstimatedDate', undefined);
            return;
        }
        try {
            const analysis = await analyzeFollowUpIntent(trimmed);
            if (analysis.hasFollowUp && analysis.days && analysis.days > 0) {
                const baseDate = new Date();
                const estimatedDate = new Date(baseDate.getTime() + analysis.days * 24 * 60 * 60 * 1000);
                setValue('followUpRequired', true); setValue('followUpDays', analysis.days); setValue('followUpEstimatedDate', estimatedDate.getTime());
            } else {
                setValue('followUpRequired', false); setValue('followUpDays', undefined); setValue('followUpEstimatedDate', undefined);
            }
        } catch (e) {
            setValue('followUpRequired', false); setValue('followUpDays', undefined); setValue('followUpEstimatedDate', undefined);
        }
    };

    const allGroupsEmpty = (watch('prescriptionGroups') || []).every((g: PrescriptionGroup) => !g.items || g.items.length === 0);

    return (
        <>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="space-y-8 pb-10">
            {/* COLOR CODE HEADER */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 text-slate-600 text-xs font-bold uppercase tracking-wider"><Eye className="w-4 h-4" /> Código de colores:</div>
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200"><Eye className="w-3 h-3" /> Amarillo</span>
                    <span className="text-xs text-slate-600">Visible para el paciente (receta, PDF)</span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200"><Lock className="w-3 h-3" /> Azul</span>
                    <span className="text-xs text-slate-600">Interno (no se muestra al paciente)</span>
                </div>
            </div>

            {/* Resumen de clasificación de epilepsia — visible y editable */}
            {epilepsyDetected && (epilepsyType || epilepsyEtiologies.length > 0 || epilepsyCrisisTypes.length > 0) && (
                <div className="p-4 bg-violet-50 border-2 border-violet-200 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-violet-700 uppercase tracking-widest">
                            Clasificación de Epilepsia
                        </p>
                        <button
                            type="button"
                            onClick={() => setShowEpilepsyModal(true)}
                            className="text-xs font-bold text-violet-700 underline hover:text-violet-900"
                        >
                            Editar
                        </button>
                    </div>
                    {epilepsyType && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[9px] font-bold text-violet-500 uppercase w-16">Tipo:</span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 border border-violet-200">
                                {epilepsyType}
                            </span>
                        </div>
                    )}
                    {epilepsyEtiologies.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[9px] font-bold text-violet-500 uppercase w-16">Etiologías:</span>
                            {epilepsyEtiologies.map(e => (
                                <span key={e} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 border border-violet-200">
                                    {e}
                                </span>
                            ))}
                        </div>
                    )}
                    {epilepsyCrisisTypes.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[9px] font-bold text-violet-500 uppercase w-16">Crisis:</span>
                            {epilepsyCrisisTypes.map(c => (
                                <span key={c} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 border border-violet-200">
                                    {c}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
            {consultationType !== 'Reconsulta' && (
            <section aria-label="Medicamentos que el paciente refiere tomar actualmente" className="rounded-2xl border-2 border-sky-300 bg-sky-50 p-5">
                <div className="flex items-center gap-2">
                    <Pill className="h-5 w-5 text-sky-800" />
                    <h4 className="text-lg font-bold text-sky-950">Medicamentos que el paciente refiere tomar actualmente</h4>
                </div>
                <p className="mt-1 text-sm text-sky-900">Registro del paciente o residente. Confirme nombre, dosis y frecuencia antes de recetar; esta lista no agrega medicamentos a la receta.</p>
                {reportedMedicationsError ? (
                    <p role="alert" className="mt-3 text-sm font-semibold text-red-800">No se pudo cargar este registro. Vuelva a abrir la consulta.</p>
                ) : !reportedPatient ? (
                    <p className="mt-3 text-sm text-sky-800">Cargando medicamentos referidos…</p>
                ) : currentReportedMedications.length === 0 ? (
                    <p className="mt-3 rounded-xl border border-sky-200 bg-white p-3 text-sm text-slate-700">No hay medicamentos actuales registrados por el paciente o residente.</p>
                ) : (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {currentReportedMedications.map(item => (
                            <div key={item.id} className="rounded-xl border border-sky-200 bg-white p-3">
                                <p className="font-bold text-slate-900">{item.name}</p>
                                <p className="mt-1 text-sm text-slate-700"><strong>Dosis:</strong> {item.dose || 'No indicada'}</p>
                                <p className="text-sm text-slate-700"><strong>Frecuencia:</strong> {item.frequency || 'No indicada'}</p>
                            </div>
                        ))}
                    </div>
                )}
                {reportedPatient && !Array.isArray(reportedPatient.reportedMedications) && currentReportedMedications.length > 0 && (
                    <p className="mt-2 text-xs font-semibold text-amber-800">Registro anterior en texto libre; el residente aún no lo ha separado en medicamentos individuales.</p>
                )}
            </section>
            )}
            <div id="field-prescription" className="space-y-6 bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5">
                <h4 className="text-lg font-bold text-slate-800 flex flex-wrap items-center gap-2">
                    <div className="bg-emerald-600 text-white p-1.5 rounded-lg ring-2 ring-emerald-300 ring-offset-2 ring-offset-emerald-50 shadow-[0_0_0_3px_rgba(16,185,129,0.15)]"><Pill className="w-4 h-4" /></div>
                    <span className="bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-lg border border-emerald-200">Recetas de Medicamentos</span>
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                        <button
                            type="button"
                            onClick={openPrescriptionPreview}
                            disabled={!reportedPatient || previewLoading}
                            title={!reportedPatient ? 'Cargando datos del paciente…' : 'Ver cómo quedará la receta en PDF'}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-sm transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {previewLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                            Vista previa
                        </button>
                        <button type="button" onClick={addNewGroup}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm">
                            <Plus className="w-3.5 h-3.5" /> Agregar Receta
                        </button>
                    </div>
                </h4>

                <section className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4" aria-label="Tratamiento de la última cita con receta">
                    <div className="flex items-start gap-3">
                        <History className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" />
                        <div className="min-w-0 flex-1">
                            <h5 className="font-bold text-indigo-950">Tratamiento de la última cita con medicamentos recetados</h5>
                            {loadingPreviousPrescription ? (
                                <p className="mt-2 flex items-center gap-2 text-sm text-indigo-800"><Loader2 className="h-4 w-4 animate-spin" />Buscando la última receta del paciente…</p>
                            ) : previousPrescription ? (
                                <>
                                    <p className="mt-1 text-sm text-indigo-800">
                                        Receta del {new Date(previousPrescription.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })}. Seleccione por medicamento si mantiene la dosis o la ajusta; confirme la vigencia clínica antes de agregarlo.
                                    </p>
                                    <div className="mt-3 space-y-2">
                                        {previousPrescription.items.map((item, index) => (
                                            <div key={`${item.medId}-${item.name}-${index}`} className="flex flex-col gap-2 rounded-lg border border-indigo-100 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-slate-900">{item.name}</p>
                                                    <p className="text-sm text-slate-600">Dosis de la última receta: {item.dosage || 'Sin indicación registrada'}</p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => keepPreviousTreatment(item)}
                                                    disabled={keptTreatmentKeys.has(item.medId || normalizeText(item.name))}
                                                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-800 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-indigo-700"
                                                >
                                                    <Pill className="h-4 w-4" /> {keptTreatmentKeys.has(item.medId || normalizeText(item.name)) ? 'Ya aplicado' : 'Mantener tratamiento'}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            ) : (
                                <p className="mt-1 text-sm text-indigo-800">No hay una consulta previa finalizada con medicamentos recetados.</p>
                            )}
                        </div>
                    </div>
                </section>

                {/* SHARED MEDICINE SEARCH */}
                <div className="relative z-20 space-y-3" ref={containerRef}>
                    <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl w-fit">
                        <button type="button" onClick={() => handleSourceChange('all')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${filterSource === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>Todos</button>
                        <button type="button" onClick={() => handleSourceChange('inventory')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${filterSource === 'inventory' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}><Pill className="w-3 h-3" /> Farmacia</button>
                        <button type="button" onClick={() => handleSourceChange('external')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${filterSource === 'external' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}><ExternalLink className="w-3 h-3" /> Externos</button>
                    </div>
                    <div className="flex items-center gap-2 p-1 bg-violet-50 rounded-xl w-fit border border-violet-100">
                        <button type="button" onClick={() => handleSearchModeChange('all')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${searchMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`} title="Buscar por nombre, marca O molécula">🔍 Todo</button>
                        <button type="button" onClick={() => handleSearchModeChange('molecule')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${searchMode === 'molecule' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`} title="Buscar SOLO por principio activo (molécula)">🧪 Solo molécula</button>
                    </div>
                    <div className="flex gap-2">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-3 text-slate-400 w-5 h-5" />
                            <input ref={searchInputRef} type="text" value={searchTerm} onChange={handleSearchChange} onFocus={handleFocus} disabled={loading}
                                placeholder={loading ? "Cargando catálogo..." : (searchMode === 'molecule' ? "Buscar SOLO por principio activo..." : "Buscar por nombre, marca o principio activo...")}
                                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-emerald-500 outline-none shadow-sm bg-white text-slate-900 text-sm md:text-base disabled:bg-slate-50 disabled:text-slate-400" autoComplete="off" />
                        </div>
                        <button type="button" onClick={addManualExternal}
                            className="bg-slate-900 text-white px-4 rounded-xl hover:bg-slate-800 transition shadow-lg shadow-slate-900/20 flex items-center gap-2" title="Agregar manual como externo">
                            <Plus className="w-5 h-5" />
                        </button>
                    </div>
                    {/* Group selector for adding meds */}
                    {groupFields.length > 1 && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-bold">Agregar a:</span>
                            {groupFields.map((g: any, idx: number) => (
                                <button key={g.id} type="button" onClick={() => setActiveGroupIndex(idx)}
                                    className={`px-2 py-1 rounded-lg text-xs font-bold transition ${activeGroupIndex === idx ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                                    {watch(`prescriptionGroups.${idx}.title`) || `Receta ${idx + 1}`}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                <AnimatePresence>
                    {showDropdown && (
                        <motion.ul ref={dropdownPanelRef} style={dropdownStyle}
                            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                            className="fixed bg-white border border-slate-200 rounded-xl shadow-2xl overflow-y-auto z-[120] [scrollbar-width:auto] [scrollbar-color:#94a3b8_#e2e8f0] [&::-webkit-scrollbar]:w-4 [&::-webkit-scrollbar-track]:bg-slate-200 [&::-webkit-scrollbar-thumb]:bg-slate-500 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-2 [&::-webkit-scrollbar-thumb]:border-slate-200">
                            {searchResults.length > 0 ? searchResults.map(med => {
                                const matchType = getMatchType(med, searchTerm);
                                return (
                                    <li key={med.id} onMouseDown={(e) => { e.preventDefault(); addMedicineToGroup(med, activeGroupIndex); }}
                                        className="p-3 hover:bg-emerald-50 cursor-pointer border-b border-slate-50 flex justify-between group items-center">
                                        <div className="flex-1 min-w-0">
                                            <span className="font-bold text-slate-800 flex items-center gap-2 group-hover:text-emerald-700 text-sm flex-wrap">
                                                <span>{highlightMatch(med.name, searchTerm)}</span>
                                                {matchType === 'molecule' && <span className="text-[10px] bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full border border-violet-200 font-semibold">🧪 Molécula</span>}
                                                {matchType === 'name' && <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200 font-semibold">💊 Nombre</span>}
                                                {matchType === 'brand' && <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200 font-semibold">🏷️ Marca</span>}
                                                {med.isExternal && <span className="text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full border border-amber-200 font-semibold"><ExternalLink className="w-3 h-3" /> Externo</span>}
                                            </span>
                                            <span className="text-xs text-slate-500 block">
                                                {med.presentation}
                                                {med.brandName && <> • Marca: <span className={matchType === 'brand' ? 'bg-blue-50 font-semibold' : ''}>{highlightMatch(med.brandName, searchTerm)}</span></>}
                                                {med.activeIngredient && <> • Principio activo: <span className={matchType === 'molecule' ? 'bg-violet-50 font-semibold text-violet-700' : ''}>{highlightMatch(med.activeIngredient, searchTerm)}</span></>}
                                            </span>
                                        </div>
                                        <div className="text-right shrink-0 ml-2">
                                            {(!med.isExternal && med.stock !== undefined) && (
                                                <span className={`text-xs font-bold px-2 py-1 rounded ${med.stock > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>Stock: {med.stock}</span>
                                            )}
                                        </div>
                                    </li>
                                );
                            }) : (
                                <li className="p-4 text-center text-slate-400 italic text-sm">
                                    {searchMode === 'molecule' ? 'No se encontraron medicamentos con esa molécula.' : 'No se encontraron medicamentos con ese criterio.'}
                                </li>
                            )}
                        </motion.ul>
                    )}
                </AnimatePresence>

                {/* PRESCRIPTION GROUPS */}
                <div className="space-y-6" ref={prescriptionGroupsRef}>
                    <AnimatePresence>
                        {groupFields.map((groupField: any, groupIndex: number) => {
                            const groupData = watch(`prescriptionGroups.${groupIndex}`) as PrescriptionGroup;
                            const items = groupData?.items || [];
                            return (
                                <motion.div key={groupField.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                                    className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                                    {/* Group Header */}
                                    <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
                                        <div className="flex items-center gap-3 flex-1">
                                            <Pill className="w-4 h-4 text-emerald-600" />
                                            <input type="text" {...register(`prescriptionGroups.${groupIndex}.title`)}
                                                className="text-sm font-bold text-slate-800 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none transition px-1 py-0.5" />
                                            <span className="text-[11px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{items.length} medicamento(s)</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button type="button" onClick={() => setActiveGroupIndex(groupIndex)}
                                                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${activeGroupIndex === groupIndex ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                                                {activeGroupIndex === groupIndex ? 'ACTIVO' : 'Seleccionar'}
                                            </button>
                                            {groupFields.length > 1 && (
                                                <button type="button" onClick={() => removeGroup(groupIndex)}
                                                    className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Eliminar receta">
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    {/* Group Items */}
                                    <div className="p-4 space-y-2">
                                        <AnimatePresence>
                                            {items.map((item: any, itemIndex: number) => {
                                                const isExt = item.isExternal;
                                                return (
                                                    <motion.div key={`${groupField.id}-${itemIndex}`}
                                                        initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                                                        className={`p-3 rounded-lg border flex flex-col md:flex-row gap-3 items-start md:items-center ${isExt ? 'bg-amber-50/50 border-amber-200' : 'bg-white border-slate-100'}`}>
                                                        <div className="w-full md:w-1/3">
                                                            <div className="font-bold text-slate-800 flex items-center gap-2 text-sm">
                                                                {isExt && <ExternalLink className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                                                                {item.name}
                                                            </div>
                                                            <p className="text-[11px] text-slate-400">{isExt ? 'Externo' : item.presentation}</p>
                                                        </div>
                                                        <div className="flex-1 w-full flex items-center gap-2">
                                                            <div className="flex-1">
                                                                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Indicaciones / Dosis / Duración</label>
                                                                <input type="text" value={item.dosage || ''}
                                                                    onChange={e => {
                                                                        const nextDosage = e.target.value;
                                                                        setValue(`prescriptionGroups.${groupIndex}.items.${itemIndex}.dosage`, nextDosage, { shouldDirty: true });
                                                                        if (item.previousDosage !== undefined) {
                                                                            const decision = normalizeText(nextDosage.trim()) === normalizeText((item.previousDosage || '').trim()) ? 'maintained' : 'dose_adjusted';
                                                                            setValue(`prescriptionGroups.${groupIndex}.items.${itemIndex}.treatmentDecision`, decision, { shouldDirty: true });
                                                                        }
                                                                    }}
                                                                    onBlur={() => handleCalculateRow(groupIndex, itemIndex)}
                                                                    placeholder="Indicaciones / Dosis / Duración"
                                                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm text-slate-900 bg-white" />
                                                                {item.treatmentDecision === 'maintained' && (
                                                                    <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Mantiene su dosis de la última receta</p>
                                                                )}
                                                                {item.treatmentDecision === 'dose_adjusted' && (
                                                                    <p className="mt-1 text-xs font-semibold text-amber-700">Dosis ajustada: {item.previousDosage || 'sin dosis previa'} → {item.dosage || 'sin dosis indicada'}</p>
                                                                )}
                                                            </div>
                                                            <div className="w-24 shrink-0">
                                                                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Cantidad (uds.)</label>
                                                                <input
                                                                    type="number"
                                                                    min={0.01}
                                                                    step="any"
                                                                    {...register(`prescriptionGroups.${groupIndex}.items.${itemIndex}.quantity`, {
                                                                        setValueAs: (value) => {
                                                                            const parsed = Number(value);
                                                                            return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
                                                                        },
                                                                        min: 0.01,
                                                                    })}
                                                                    title="Unidades totales de la receta. La IA la sugiere; puedes corregirla."
                                                                    className="w-full px-2 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm font-bold text-slate-800 bg-white"
                                                                />
                                                            </div>
                                                            <button type="button" onClick={() => removeItemFromGroup(groupIndex, itemIndex)}
                                                                className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition" title="Eliminar">
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </motion.div>
                                                );
                                            })}
                                        </AnimatePresence>
                                        {items.length === 0 && (
                                            <p className="text-xs text-slate-400 italic text-center py-4">Sin medicamentos. Busque y seleccione arriba.</p>
                                        )}
                                    </div>
                                    {/* Group Notes */}
                                    <div className="px-4 pb-4">
                                        <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
                                            <StickyNote className="w-3 h-3" /> Nota para esta receta (Opcional)
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200 ml-1"><Eye className="w-2 h-2" /> Visible</span>
                                        </label>
                                        <textarea rows={2} {...register(`prescriptionGroups.${groupIndex}.notes`)}
                                            placeholder="Observaciones específicas de esta receta..."
                                            className="w-full text-sm bg-yellow-50/50 border border-yellow-200 rounded-lg p-2 focus:ring-2 focus:ring-yellow-400 focus:border-transparent placeholder:text-slate-400 text-yellow-900 resize-none" />
                                    </div>
                                </motion.div>
                            );
                        })}
                    </AnimatePresence>
                </div>

                {/* NO PRESCRIPTION REASON */}
                {allGroupsEmpty && (
                    <div className="p-6 border-2 border-dashed border-blue-300 rounded-xl bg-blue-50/30 flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-blue-800 font-bold"><AlertTriangle className="w-5 h-5" /> Sin medicamentos recetados</div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 uppercase tracking-wider"><Lock className="w-3 h-3" /> Interno</span>
                        </div>
                        <p className="text-sm text-slate-600">Como no se han agregado medicamentos a la receta, es obligatorio indicar el motivo.</p>
                        <textarea id="no-prescription-reason-input" {...register('noPrescriptionReasonText')} rows={2}
                            placeholder="Ej: Se remite a especialista, alta médica, el paciente ya cuenta con medicación..."
                            className="w-full text-sm bg-blue-50/50 border border-blue-200 rounded-xl p-3 focus:ring-2 focus:ring-blue-400 focus:border-transparent placeholder:text-blue-300 text-blue-900 shadow-sm resize-none" />
                    </div>
                )}
            </div>

            {/* 3. OBSERVACIONES Y RECONSULTA */}
            <div className="border-t pt-6">
                <h4 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
                    <div className="bg-yellow-500 text-white p-1.5 rounded-lg"><StickyNote className="w-4 h-4" /></div>
                    3. Observaciones y Recomendaciones
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200 uppercase tracking-wider ml-auto"><Eye className="w-3 h-3" /> Visible para el paciente</span>
                </h4>
                <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2 block flex items-center gap-2">
                        <StickyNote className="w-3 h-3 text-yellow-600" /> Nota para el Paciente / Cuidados Generales (Opcional)
                    </label>
                    <textarea rows={4} {...register('prescriptionNotes')}
                        placeholder="Especifique reposo, dieta, cuidados de heridas, uso de compresas, signos de alarma..."
                        className="w-full text-sm bg-yellow-50/50 border border-yellow-200 rounded-xl p-4 focus:ring-2 focus:ring-yellow-400 focus:border-transparent placeholder:text-slate-400 text-yellow-900 shadow-sm resize-none" />
                    <p className="text-[10px] text-slate-400 mt-2 ml-1">Estas observaciones aparecerán impresas en la receta médica (color amarillo = visible para el paciente).</p>
                </div>
                <div className="mt-5">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2 block flex items-center gap-2">
                        <StickyNote className="w-3 h-3 text-yellow-600" /> Reconsulta / Próxima cita
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200 uppercase tracking-wider"><Eye className="w-2.5 h-2.5" /> Visible para el paciente</span>
                    </label>
                    <input id="follow-up-request-input" type="text" {...register('followUpRequestText', { required: true })}
                        placeholder='Ej: Reconsulta en 2 semanas, en 6 meses, verlo en 10 días...'
                        className={`w-full text-sm bg-yellow-50/50 border rounded-xl p-3 focus:ring-2 focus:border-transparent placeholder:text-slate-400 text-yellow-900 shadow-sm ${followUpTouched && !followUpRequestText?.trim() ? 'border-red-300 focus:ring-red-200' : 'border-yellow-200 focus:ring-yellow-200'}`}
                        onBlur={(e) => { setFollowUpTouched(true); handleFollowUpBlur(e.target.value); }} />
                    {followUpTouched && !followUpRequestText?.trim() && <p className="text-[10px] text-red-500 mt-1 font-bold">La reconsulta / próxima cita es obligatoria.</p>}
                    {followUpEstimatedDate && <p className="text-[10px] text-slate-400 mt-2 ml-1">Fecha estimada: {new Date(followUpEstimatedDate).toLocaleDateString('es-GT')} {followUpDays ? `(aprox. ${followUpDays} días)` : ''}</p>}
                </div>
            </div>

            {/* 4. NOTA MÉDICA (Opcional) */}
            <div className="border-t pt-6">
                <h4 className="text-lg font-bold text-slate-800 flex items-center gap-2 mb-4">
                    <div className="bg-blue-500 text-white p-1.5 rounded-lg"><FileText className="w-4 h-4" /></div>
                    4. Nota Médica
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200 uppercase tracking-wider ml-auto">Opcional — Puede dejarse en blanco</span>
                </h4>
                <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2 block">
                        Nota libre para el doctor (se imprime en hoja carta aparte con firma)
                    </label>
                    <textarea rows={6} {...register('medicalNote')}
                        placeholder="Escriba aquí cualquier nota médica adicional... o deje en blanco para escribir a mano al imprimir."
                        className="w-full text-sm bg-white border border-blue-200 rounded-xl p-4 focus:ring-2 focus:ring-blue-400 focus:border-transparent placeholder:text-slate-400 text-slate-800 shadow-sm resize-none" />
                    <p className="text-[10px] text-slate-400 mt-2 ml-1">Esta nota se imprime como documento separado en hoja carta. Si se deja en blanco, el PDF sale con espacio para escribir a mano.</p>
                </div>
            </div>
        </motion.div>

        {/* --- MODAL: CLASIFICACIÓN DE EPILEPSIA --- */}
        {showEpilepsyModal && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col">
                    <div className="bg-violet-50 px-6 py-4 border-b border-violet-100 flex justify-between items-center rounded-t-2xl">
                        <h3 className="font-bold text-violet-900 text-lg flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5" />
                            Clasificación de Epilepsia
                        </h3>
                        <button onClick={() => { if (epilepsyType) setShowEpilepsyModal(false); }} className="p-2 bg-white rounded-full text-violet-800/60 hover:text-red-500 hover:bg-red-50 transition border border-violet-100">
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    <div className="p-6 overflow-y-auto custom-scrollbar space-y-6">
                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3 block">
                                Tipo de Epilepsia <span className="text-red-500">*</span>
                            </label>
                            <div className="space-y-2">
                                {EPILEPSY_TYPES.map(type => (
                                    <label key={type} className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${epilepsyType === type ? 'border-violet-500 bg-violet-50' : 'border-slate-200 hover:border-violet-300'}`}>
                                        <input type="radio" name="epilepsyType" value={type} checked={epilepsyType === type} onChange={e => { setEpilepsyType(e.target.value); setValue('epilepsyType', e.target.value); }} className="w-4 h-4 text-violet-600" />
                                        <span className="text-sm font-medium text-slate-700">{type}</span>
                                    </label>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => { setEpilepsyType(NOT_ASSIGNABLE); setValue('epilepsyType', NOT_ASSIGNABLE); }}
                                  className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 border-dashed transition-all ${epilepsyType === NOT_ASSIGNABLE ? 'border-slate-500 bg-slate-50' : 'border-slate-300 hover:border-slate-400'}`}
                                >
                                  <input type="radio" readOnly checked={epilepsyType === NOT_ASSIGNABLE} className="w-4 h-4 text-slate-600" />
                                  <span className="text-sm font-medium text-slate-600">{NOT_ASSIGNABLE}</span>
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3 block">
                                Etiologías <span className="text-red-500">*</span>
                            </label>
                            <div className="flex flex-wrap gap-2">
                                {EPILEPSY_ETIOLOGIES.map(eti => (
                                    <button key={eti} type="button" onClick={() => { const next = epilepsyEtiologies.includes(eti) ? epilepsyEtiologies.filter(e => e !== eti) : [...epilepsyEtiologies, eti]; setEpilepsyEtiologies(next); setValue('epilepsyEtiologies', next); }} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${epilepsyEtiologies.includes(eti) ? 'bg-violet-100 border-violet-300 text-violet-700' : 'bg-white border-slate-200 text-slate-600 hover:border-violet-300'}`}>
                                        {eti}
                                    </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => { setEpilepsyEtiologies([NOT_ASSIGNABLE]); setValue('epilepsyEtiologies', [NOT_ASSIGNABLE]); }}
                                  className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 border-dashed transition-all ${epilepsyEtiologies.includes(NOT_ASSIGNABLE) ? 'bg-slate-100 border-slate-400 text-slate-600' : 'bg-white border-slate-300 text-slate-500 hover:border-slate-400'}`}
                                >
                                  {NOT_ASSIGNABLE}
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3 block">
                                Tipos de Crisis <span className="text-red-500">*</span>
                            </label>
                            <div className="flex flex-wrap gap-2">
                                {EPILEPSY_CRISIS_TYPES.map(crisis => (
                                    <button key={crisis} type="button" onClick={() => { const next = epilepsyCrisisTypes.includes(crisis) ? epilepsyCrisisTypes.filter(c => c !== crisis) : [...epilepsyCrisisTypes, crisis]; setEpilepsyCrisisTypes(next); setValue('epilepsyCrisisTypes', next); }} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${epilepsyCrisisTypes.includes(crisis) ? 'bg-violet-100 border-violet-300 text-violet-700' : 'bg-white border-slate-200 text-slate-600 hover:border-violet-300'}`}>
                                        {crisis}
                                    </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => { setEpilepsyCrisisTypes([NOT_ASSIGNABLE]); setValue('epilepsyCrisisTypes', [NOT_ASSIGNABLE]); }}
                                  className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 border-dashed transition-all ${epilepsyCrisisTypes.includes(NOT_ASSIGNABLE) ? 'bg-slate-100 border-slate-400 text-slate-600' : 'bg-white border-slate-300 text-slate-500 hover:border-slate-400'}`}
                                >
                                  {NOT_ASSIGNABLE}
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Validación: todas las secciones son obligatorias */}
                    {!epilepsyType || epilepsyEtiologies.length === 0 || epilepsyCrisisTypes.length === 0 ? (
                      <p className="px-6 pt-3 text-[11px] font-bold text-red-600">Complete todas las secciones o marque "No asignable" para continuar.</p>
                    ) : null}
                    <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => { setEpilepsyType(NOT_ASSIGNABLE); setEpilepsyEtiologies([NOT_ASSIGNABLE]); setEpilepsyCrisisTypes([NOT_ASSIGNABLE]); setValue('epilepsyType', NOT_ASSIGNABLE); setValue('epilepsyEtiologies', [NOT_ASSIGNABLE]); setValue('epilepsyCrisisTypes', [NOT_ASSIGNABLE]); }}
                        className="px-4 py-2 text-sm font-bold rounded-xl border-2 border-dashed border-slate-300 text-slate-600 hover:border-slate-400 hover:bg-slate-50 transition-colors"
                      >
                        Marcar todo como no asignable
                      </button>
                      <div className="flex gap-3">
                        <button onClick={() => { if (epilepsyType) setShowEpilepsyModal(false); }} className="px-4 py-2 text-sm font-bold rounded-xl text-slate-500 hover:bg-slate-100 transition-colors">
                            Cancelar
                        </button>
                        <button onClick={() => { if (epilepsyType) setShowEpilepsyModal(false); }} disabled={!epilepsyType || epilepsyEtiologies.length === 0 || epilepsyCrisisTypes.length === 0} className="px-6 py-2 text-sm font-bold rounded-xl bg-violet-600 text-white hover:bg-violet-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                            Guardar
                        </button>
                      </div>
                    </div>
                </div>
            </div>
        )}

        <PrescriptionPreviewModal
          open={previewOpen}
          onClose={closePrescriptionPreview}
          onRetry={openPrescriptionPreview}
          pdfUrl={previewUrl}
          loading={previewLoading}
          error={previewError}
          patientName={reportedPatient?.fullName}
        />
        </>
    );
};
