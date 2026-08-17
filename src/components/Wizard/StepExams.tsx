import * as React from 'react';
import { useState, useEffect } from 'react';
import { useFormContext } from 'react-hook-form';
import { Share2, FileText, CheckSquare, Square, Stethoscope, X, FlaskConical, StickyNote, Trash2, ArrowDownCircle, Microscope, PenTool, BadgeCheck, ChevronDown, ChevronRight, CheckCircle2, XCircle, ListChecks, Sparkles, Eye, Lock } from 'lucide-react';
import { Pathology, ReferralGroup, Patient } from '../../types.ts';
import { motion, AnimatePresence } from 'framer-motion';
import { ExamValidationModal } from './ExamValidationModal';
import { DiagnosticProfile, ALL_PROFILES, LAB_SUBCATEGORIES, suggestProfileForPathology } from '../../data/diagnosticProfiles';
import { getDiagnosticProfiles, DiagnosticProfileDoc } from '../../services/diagnosticProfileService';

interface StepExamsProps {
    userSpecialties?: string[];
    patient?: Patient | null;
    appointmentType?: 'Nueva' | 'Reconsulta';
}

const OPTIONAL_EXAMS_TYPES = ['Otros'];
const EG_DURATIONS = ['1/2 hora', '1 hora', '3 horas', '5 horas', '8 horas'];

const normalizeText = (text: string) => {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
};

export const StepExams: React.FC<StepExamsProps> = ({ userSpecialties, patient, appointmentType }) => {
  const { register, watch, setValue, getValues } = useFormContext();

  const [dbProfiles, setDbProfiles] = useState<DiagnosticProfileDoc[]>([]);
  const [expandedCoreId, setExpandedCoreId] = useState<string | null>(null);
  const [expandedPdfId, setExpandedPdfId] = useState<string | null>(null);
  const [expandedLabCat, setExpandedLabCat] = useState<string | null>(null);
  const [loadingProfiles, setLoadingProfiles] = useState(true);

  const [selectedOptionals, setSelectedOptionals] = useState<{ type: string }[]>([]);
  const [otherExamsText, setOtherExamsText] = useState('');
  const [collapsedSubGroups, setCollapsedSubGroups] = useState<Set<string>>(new Set());
  const [validationModalOpen, setValidationModalOpen] = useState(false);
  const [dismissedExamSignature, setDismissedExamSignature] = useState('');
  const [pathologies, setPathologies] = useState<Pathology[]>([]);

  const referralGroups: ReferralGroup[] = watch('referralGroups') || [];
  const resonanceOrders = watch('resonanceOrders') || [];
  const eegOrders = watch('eegOrders') || [];
  const emotionalEvaluationSelections = watch('emotionalEvaluationSelections') || [];
  const autoSuggestedProfileId = watch('autoSuggestedProfile');
  const detectedPathology = watch('detectedPathology');

  // Load profiles from Firestore
  useEffect(() => {
    const load = async () => {
      setLoadingProfiles(true);
      try {
        const profiles = await getDiagnosticProfiles();
        setDbProfiles(profiles);
      } catch (e) {
        console.error('Error loading profiles:', e);
        setDbProfiles([]);
      }
      setLoadingProfiles(false);
    };
    load();
  }, []);

  // Get profiles: Firestore is source of truth, fallback to hardcoded
  const getMergedProfiles = (isCore: boolean): DiagnosticProfile[] => {
    if (dbProfiles.length > 0) {
      // Firestore is source of truth
      return dbProfiles
        .filter(dp => dp.isCore === isCore)
        .sort((a, b) => a.order - b.order)
        .map(dp => ({
          id: dp.id,
          name: dp.name,
          isCore: dp.isCore,
          exams: dp.exams,
          order: dp.order,
        }));
    }
    // Fallback to hardcoded if Firestore is empty
    return ALL_PROFILES.filter(p => p.isCore === isCore);
  };

  const coreProfiles = getMergedProfiles(true);
  const pdfProfiles = getMergedProfiles(false);

  // Auto-suggest profile from AI-detected pathology
  const [userManuallySelectedProfile, setUserManuallySelectedProfile] = useState(false);
  useEffect(() => {
    if (userManuallySelectedProfile) return;
    if (!autoSuggestedProfileId) {
      if (getValues('selectedProfileId')) {
        setValue('selectedProfileId', null);
      }
      return;
    }
    const allMerged = [...coreProfiles, ...pdfProfiles];
    const profile = allMerged.find(p => p.id === autoSuggestedProfileId);
    if (profile && profile.id !== getValues('selectedProfileId')) {
      setValue('selectedProfileId', profile.id);
      applyProfileToGroup(profile);
    }
  }, [autoSuggestedProfileId, dbProfiles]);

  // Load pathologies for badge display
  useEffect(() => {
    const load = async () => {
      try {
        const { getPathologies } = await import('../../services/inventoryService.ts');
        const paths = await getPathologies();
        setPathologies(paths);
      } catch (e) { console.error(e); }
    };
    load();
  }, []);

  // Restore state from form data on mount
  useEffect(() => {
    const savedProfileId = getValues('selectedProfileId');
    const savedOtherExams = getValues('otherExams');
    const savedCustomText = getValues('customOtherExams');
    if (savedProfileId) {
      const allMerged = [...coreProfiles, ...pdfProfiles];
      const profile = allMerged.find(p => p.id === savedProfileId);
      if (profile) setExpandedCoreId(profile.isCore ? profile.id : null);
    }
    if (savedOtherExams && selectedOptionals.length === 0) {
      const items = savedOtherExams.split(', ');
      const restored: { type: string }[] = [];
      items.forEach((item: string) => {
        if (OPTIONAL_EXAMS_TYPES.includes(item)) restored.push({ type: item });
      });
      if (restored.length > 0) setSelectedOptionals(restored);
    }
    if (savedCustomText) setOtherExamsText(savedCustomText);
  }, []);

  // Sync form state
  useEffect(() => {
    const optionalExamsList = new Set<string>();
    if (selectedOptionals.find(o => o.type === 'Otros') && otherExamsText.trim()) {
      const manualExams = otherExamsText.split(',').map(s => s.trim()).filter(s => s.length > 0);
      manualExams.forEach(me => optionalExamsList.add(me));
    }
    selectedOptionals.forEach(opt => {
      if (opt.type !== 'Otros' && opt.type !== 'Laboratorios') optionalExamsList.add(opt.type);
    });
    const formattedOptionals = selectedOptionals.map(opt => opt.type);
    setValue('exams', Array.from(optionalExamsList));
    setValue('otherExams', formattedOptionals.join(', '));
    setValue('customOtherExams', otherExamsText);
  }, [selectedOptionals, otherExamsText, setValue]);

  // --- PROFILE & GROUP MANAGEMENT ---
  const applyProfileToGroup = (profile: DiagnosticProfile) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const groupId = `prof-${profile.id}`;
    const existingIndex = currentGroups.findIndex(g => g.id === groupId);
    const isReconsulta = appointmentType === 'Reconsulta';
    if (existingIndex === -1) {
      currentGroups.push({
        id: groupId, pathology: profile.name,
        exams: isReconsulta ? [] : [...profile.exams],
        note: '', profileId: profile.id,
      });
    } else {
      currentGroups[existingIndex] = {
        ...currentGroups[existingIndex], pathology: profile.name, profileId: profile.id,
      };
    }
    setValue('referralGroups', currentGroups);
  };

  const toggleExamInProfile = (profileId: string, examName: string) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const groupId = `prof-${profileId}`;
    let groupIndex = currentGroups.findIndex(g => g.id === groupId);
    if (groupIndex === -1) {
      const profile = [...coreProfiles, ...pdfProfiles].find(p => p.id === profileId);
      currentGroups.push({ id: groupId, pathology: profile?.name || profileId, exams: [examName], note: '', profileId });
    } else {
      const group = currentGroups[groupIndex];
      if (group.exams.includes(examName)) {
        group.exams = group.exams.filter(e => e !== examName);
        if (group.exams.length === 0 && !group.note) currentGroups.splice(groupIndex, 1);
      } else {
        group.exams.push(examName);
      }
    }
    setValue('referralGroups', currentGroups);
  };

  const selectAllInProfile = (profileId: string) => {
    const profile = [...coreProfiles, ...pdfProfiles].find(p => p.id === profileId);
    if (!profile) return;
    const groupId = `prof-${profileId}`;
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const groupIndex = currentGroups.findIndex(g => g.id === groupId);
    if (groupIndex === -1) {
      currentGroups.push({ id: groupId, pathology: profile.name, exams: [...profile.exams], note: '', profileId });
    } else {
      currentGroups[groupIndex] = { ...currentGroups[groupIndex], exams: [...profile.exams] };
    }
    setValue('referralGroups', currentGroups);
    setDismissedExamSignature('');
    setValidationModalOpen(true);
  };

  const deselectAllInProfile = (profileId: string) => {
    const groupId = `prof-${profileId}`;
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const group = currentGroups.find(g => g.id === groupId);
    if (!group) return;
    if (group.note) {
      setValue('referralGroups', currentGroups.map(g => g.id === groupId ? { ...g, exams: [] } : g));
    } else {
      setValue('referralGroups', currentGroups.filter(g => g.id !== groupId));
    }
  };

  const isExamCheckedInGroup = (groupId: string, examName: string) => {
    const group = referralGroups.find(g => g.id === groupId);
    return group ? group.exams.includes(examName) : false;
  };

  // --- LAB TOGGLE (Otros Exámenes) ---
  const toggleLabExam = (examName: string) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const groupId = 'otros-examenes';
    let groupIndex = currentGroups.findIndex(g => g.id === groupId);
    if (groupIndex === -1) {
      currentGroups.push({ id: groupId, pathology: 'Otros Exámenes', exams: [examName], note: '' });
    } else {
      const group = currentGroups[groupIndex];
      if (group.exams.includes(examName)) {
        group.exams = group.exams.filter(e => e !== examName);
        if (group.exams.length === 0 && !group.note) currentGroups.splice(groupIndex, 1);
      } else {
        group.exams.push(examName);
      }
    }
    setValue('referralGroups', currentGroups);
  };

  const isLabExamChecked = (examName: string) => {
    const group = referralGroups.find(g => g.id === 'otros-examenes');
    return group ? group.exams.includes(examName) : false;
  };

  const selectAllInLabCategory = (items: string[]) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    let groupIndex = currentGroups.findIndex(g => g.id === 'otros-examenes');
    if (groupIndex === -1) {
      currentGroups.push({ id: 'otros-examenes', pathology: 'Otros Exámenes', exams: [...items], note: '' });
    } else {
      const existing = new Set(currentGroups[groupIndex].exams);
      items.forEach(i => existing.add(i));
      currentGroups[groupIndex] = { ...currentGroups[groupIndex], exams: Array.from(existing) };
    }
    setValue('referralGroups', currentGroups);
  };

  const deselectAllInLabCategory = (items: string[]) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const groupIndex = currentGroups.findIndex(g => g.id === 'otros-examenes');
    if (groupIndex === -1) return;
    const removeSet = new Set(items);
    currentGroups[groupIndex].exams = currentGroups[groupIndex].exams.filter(e => !removeSet.has(e));
    if (currentGroups[groupIndex].exams.length === 0 && !currentGroups[groupIndex].note) {
      currentGroups.splice(groupIndex, 1);
    }
    setValue('referralGroups', currentGroups);
  };

  const selectAllAllProfiles = () => {
    const allProfiles = [...coreProfiles, ...pdfProfiles];
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    allProfiles.forEach(profile => {
      const groupId = `prof-${profile.id}`;
      const existingIndex = currentGroups.findIndex(g => g.id === groupId);
      if (existingIndex === -1) {
        currentGroups.push({ id: groupId, pathology: profile.name, exams: [...profile.exams], note: '', profileId: profile.id });
      } else {
        currentGroups[existingIndex] = { ...currentGroups[existingIndex], exams: [...profile.exams] };
      }
    });
    setValue('referralGroups', currentGroups);
  };

  const deselectAllAllProfiles = () => {
    const allProfiles = [...coreProfiles, ...pdfProfiles];
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const profileIds = new Set(allProfiles.map(p => `prof-${p.id}`));
    setValue('referralGroups', currentGroups.filter(g => !profileIds.has(g.id)));
  };

  const allProfileExamsSelected = (() => {
    const allProfiles = [...coreProfiles, ...pdfProfiles];
    return allProfiles.every(profile => {
      const groupId = `prof-${profile.id}`;
      const group = referralGroups.find(g => g.id === groupId);
      return group && profile.exams.every(e => group.exams.includes(e));
    });
  })();

  // Resonance orders sync
  useEffect(() => {
    const allExams: string[] = [];
    referralGroups.forEach(group => (group.exams ?? []).forEach(exam => allExams.push(exam)));
    const optionalExams = getValues('exams') || [];
    optionalExams.forEach((exam: string) => allExams.push(exam));
    const unique = Array.from(new Set(allExams));
    const resonanceExams = unique.filter(exam => normalizeText(exam).includes('resonancia'));
    if (resonanceExams.length === 0) {
      if (resonanceOrders.length > 0) setValue('resonanceOrders', undefined);
      return;
    }
    const currentOrders = (getValues('resonanceOrders') || []) as any[];
    const validOrders = currentOrders.filter(order => order.examName && resonanceExams.includes(order.examName));
    const missingOrders = resonanceExams.filter(exam => !validOrders.some(order => order.examName === exam));
    setValue('resonanceOrders', [
      ...validOrders,
      ...missingOrders.map(exam => ({ examName: exam, probableDiagnosis: '', attentionNotes: '', sendResultsTo: 'Oficinas Zona 10' }))
    ], { shouldDirty: false });
  }, [referralGroups, selectedOptionals, otherExamsText]);

  // EEG orders sync
  useEffect(() => {
    const allExams: string[] = [];
    referralGroups.forEach(group => (group.exams ?? []).forEach(exam => allExams.push(exam)));
    const optionalExams = getValues('exams') || [];
    optionalExams.forEach((exam: string) => allExams.push(exam));
    const unique = Array.from(new Set(allExams));
    const eegExams = unique.filter(exam => {
      const norm = normalizeText(exam).replace(/[^a-z0-9]/g, '');
      return norm.includes('eeg') || norm.includes('electroencefalograma')
        || norm.includes('videoencefalograma') || norm.includes('videoeeg');
    });
    if (eegExams.length === 0) {
      if (eegOrders.length > 0) setValue('eegOrders', undefined);
      return;
    }
    const currentOrders = (getValues('eegOrders') || []) as any[];
    const validOrders = currentOrders.filter(order => order.examName && eegExams.includes(order.examName));
    const missingOrders = eegExams.filter(exam => !validOrders.some(order => order.examName === exam));
    setValue('eegOrders', [
      ...validOrders,
      ...missingOrders.map(exam => ({
        examName: exam, probableDiagnosis: '', duration: EG_DURATIONS[1],
        cctcg: false, cpc: false, cpcSecGeneralizadas: false,
        ausencias: false, crisisMioclonicas: false, crisisEstaticas: false,
        specialIndications: '', medicatedWith: '',
        videoMonitoringHours: '', videoMonitoringSleepDeprivation: 'No',
        ictalVideoHours: '', ictalSleepDeprivation: 'No',
        spikeDetection64: false, spikeDetection128: false,
        spikeDetectionHours: '', p300: false
      }))
    ], { shouldDirty: false });
  }, [referralGroups, selectedOptionals, otherExamsText]);

  // Auto-open validation modal
  useEffect(() => {
    const allExamsList: string[] = [];
    referralGroups.forEach(group => (group.exams ?? []).forEach(exam => allExamsList.push(exam)));
    const optionalExams = getValues('exams') || [];
    optionalExams.forEach((exam: string) => allExamsList.push(exam));
    const unique = Array.from(new Set(allExamsList));
    const hasResonance = unique.some(exam => normalizeText(exam).includes('resonancia'));
    const hasEeg = unique.some(exam => {
      const norm = normalizeText(exam).replace(/[^a-z0-9]/g, '');
      return norm.includes('eeg') || norm.includes('electroencefalograma')
        || norm.includes('videoencefalograma') || norm.includes('videoeeg');
    });
    const hasEmotionalEval = unique.some(exam => normalizeText(exam).includes('evaluacion emocional'));
    const currentSignature = [hasResonance, hasEeg, hasEmotionalEval].join(',');
    if ((hasResonance || hasEeg || hasEmotionalEval) && !validationModalOpen) {
      if (dismissedExamSignature && currentSignature === dismissedExamSignature) return;
      setValidationModalOpen(true);
    }
  }, [referralGroups, validationModalOpen, dismissedExamSignature, getValues]);

  const allExams = (() => {
    const list: string[] = [];
    referralGroups.forEach(group => (group.exams ?? []).forEach(exam => list.push(exam)));
    const optionalExams = getValues('exams') || [];
    optionalExams.forEach((exam: string) => list.push(exam));
    return Array.from(new Set(list));
  })();
  const resonanceExams = allExams.filter(exam => normalizeText(exam).includes('resonancia'));
  const eegExams = allExams.filter(exam => {
    const norm = normalizeText(exam).replace(/[^a-z0-9]/g, '');
    return norm.includes('eeg') || norm.includes('electroencefalograma')
      || norm.includes('videoencefalograma') || norm.includes('videoeeg');
  });

  // --- OPTIONAL CATEGORIES LOGIC ---
  const toggleOptionalCategory = (type: string) => {
    const exists = selectedOptionals.find(o => o.type === type);
    if (exists) {
      setSelectedOptionals(prev => prev.filter(o => o.type !== type));
      if (type === 'Otros') setOtherExamsText('');
    } else {
      setSelectedOptionals(prev => [...prev, { type }]);
    }
  };

  const updateGroupNote = (groupId: string, note: string) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const group = currentGroups.find(g => g.id === groupId);
    if (group) { group.note = note; setValue('referralGroups', currentGroups); }
  };

  const removeGroup = (groupId: string) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    setValue('referralGroups', currentGroups.filter(g => g.id !== groupId));
  };

  const removeExamFromGroup = (groupId: string, examName: string) => {
    const currentGroups = [...(getValues('referralGroups') || [])] as ReferralGroup[];
    const group = currentGroups.find(g => g.id === groupId);
    if (group) {
      group.exams = group.exams.filter(e => e !== examName);
      if (group.exams.length === 0 && !group.note) {
        setValue('referralGroups', currentGroups.filter(g => g.id !== groupId));
        return;
      }
      setValue('referralGroups', currentGroups);
    }
  };

  // --- RENDER A PROFILE CARD ---
  const renderProfileCard = (profile: DiagnosticProfile, expandedId: string | null, setExpanded: (id: string | null) => void) => {
    const groupId = `prof-${profile.id}`;
    const isSelected = referralGroups.some(g => g.id === groupId);
    const isExpanded = expandedId === profile.id;
    const group = referralGroups.find(g => g.id === groupId);
    const selectedCount = group?.exams.length || 0;

    return (
      <motion.div key={profile.id} layout className={`border-2 rounded-xl overflow-hidden transition-all ${isSelected ? 'border-brand-400 bg-brand-50/50 shadow-md' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
        <button type="button" onClick={() => setExpanded(isExpanded ? null : profile.id)}
          className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50/50 transition-colors">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${isSelected ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
              {isSelected ? <CheckCircle2 className="w-4 h-4" /> : profile.order}
            </div>
            <div className="text-left">
              <p className={`text-sm font-bold ${isSelected ? 'text-brand-700' : 'text-slate-800'}`}>{profile.name}</p>
              <p className="text-[11px] text-slate-400">{profile.exams.length} exámenes{selectedCount > 0 && ` · ${selectedCount} seleccionados`}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isSelected && <span className="text-[10px] font-bold bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full">ACTIVO</span>}
            {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
          </div>
        </button>

        <AnimatePresence>
          {isExpanded && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
              <div className="px-4 pb-4 border-t border-slate-100">
                <div className="flex items-center justify-between mt-3 mb-3">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Pruebas incluidas</p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => selectAllInProfile(profile.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm">
                      <CheckCircle2 className="w-3 h-3" /> Aceptar todo
                    </button>
                    <button type="button" onClick={() => deselectAllInProfile(profile.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-200 text-slate-600 hover:bg-slate-300 transition">
                      <XCircle className="w-3 h-3" /> Deseleccionar
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {profile.exams.map(exam => {
                    const checked = isExamCheckedInGroup(groupId, exam);
                    return (
                      <motion.div key={exam} whileTap={{ scale: 0.97 }} onClick={() => toggleExamInProfile(profile.id, exam)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-all select-none ${checked ? 'bg-brand-600 border-brand-600 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                        {checked ? <CheckSquare className="w-4 h-4 shrink-0" /> : <Square className="w-4 h-4 text-slate-300 shrink-0" />}
                        <span className="text-xs font-medium">{exam}</span>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  };

  // --- RENDER LAB SUBCATEGORY ---
  const renderLabSubcategory = (cat: { title: string; items: string[] }) => {
    const isExpanded = expandedLabCat === cat.title;
    const selectedCount = cat.items.filter(item => isLabExamChecked(item)).length;
    const allSelected = selectedCount === cat.items.length;
    return (
      <div key={cat.title} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <button type="button" onClick={() => setExpandedLabCat(isExpanded ? null : cat.title)}
          className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors">
          <div className="flex items-center gap-2">
            {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
            <span className="text-sm font-bold text-slate-700">{cat.title}</span>
            <span className="text-xs text-slate-400 font-medium">({cat.items.length})</span>
          </div>
          {selectedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" /> {selectedCount}/{cat.items.length}
            </span>
          )}
        </button>
        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
              <div className="p-3 border-t border-slate-100 bg-slate-50/40">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] text-slate-400">{selectedCount}/{cat.items.length} seleccionados</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => selectAllInLabCategory(cat.items)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm">
                      <CheckCircle2 className="w-3 h-3" /> Todo
                    </button>
                    <button type="button" onClick={() => deselectAllInLabCategory(cat.items)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-200 text-slate-600 hover:bg-slate-300 transition">
                      <XCircle className="w-3 h-3" /> Ninguno
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {cat.items.map(item => {
                  const checked = isLabExamChecked(item);
                  return (
                    <motion.div key={item} whileTap={{ scale: 0.95 }} onClick={() => toggleLabExam(item)}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all select-none ${checked ? 'bg-brand-600 border-brand-600 text-white shadow-md' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                      {checked ? <CheckSquare className="w-4 h-4 text-white"/> : <Square className="w-4 h-4 text-slate-300"/>}
                      <span className="text-sm font-medium">{item}</span>
                    </motion.div>
                  );
                })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8 pb-10">

       {/* COLOR CODE HEADER */}
       <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
           <div className="flex items-center gap-2 text-slate-600 text-xs font-bold uppercase tracking-wider">
               <Eye className="w-4 h-4" /> Código de colores:
           </div>
           <div className="flex items-center gap-2">
               <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200">
                   <Eye className="w-3 h-3" /> Amarillo
               </span>
               <span className="text-xs text-slate-600">Visible para el paciente (receta, PDF de laboratorios)</span>
           </div>
           <div className="flex items-center gap-2">
               <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                   <Lock className="w-3 h-3" /> Azul
               </span>
               <span className="text-xs text-slate-600">Interno (no se muestra al paciente)</span>
           </div>
       </div>

       {/* TITLE */}
       <div className="flex items-center justify-between border-b pb-4 mb-6">
        <div>
            <h3 className="text-xl font-semibold text-slate-800">Exámenes de Diagnóstico</h3>
            <span className="text-xs text-slate-400 font-medium bg-slate-100 px-2 py-0.5 rounded ml-2">Opcional</span>
        </div>
        <span className="text-sm font-medium text-brand-600 bg-brand-50 px-3 py-1 rounded-full">Paso 2 de 4</span>
       </div>

       {/* PATHOLOGY BADGE */}
       {detectedPathology && (
         <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-3">
           <Sparkles className="w-4 h-4 text-emerald-600" />
           <span className="text-sm text-emerald-800">
             <span className="font-bold">Patología detectada:</span> {detectedPathology}
           </span>
           <span className="text-xs text-emerald-600 bg-emerald-100 px-2 py-0.5 rounded-full">
             {referralGroups.length > 0 ? `${referralGroups.length} grupo(s) activo(s)` : 'Sin grupos asignados'}
           </span>
         </div>
       )}

       {/* SECTION 1: PERFILES */}
       <div>
         <div className="flex items-center justify-between mb-4">
           <div className="flex items-center gap-2">
             <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-red-500 to-orange-500 flex items-center justify-center">
               <Sparkles className="w-4 h-4 text-white" />
             </div>
             <div>
               <h4 className="text-base font-bold text-slate-800">Perfiles</h4>
               <p className="text-xs text-slate-400">Perfiles prioritarios — click para expandir y seleccionar exámenes</p>
             </div>
           </div>
           <div className="flex items-center gap-1.5">
             <button type="button" onClick={selectAllAllProfiles}
               className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm">
               <CheckCircle2 className="w-3.5 h-3.5" /> Seleccionar todo
             </button>
             <button type="button" onClick={deselectAllAllProfiles}
               className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-200 text-slate-600 hover:bg-slate-300 transition">
               <XCircle className="w-3.5 h-3.5" /> Deseleccionar todo
             </button>
           </div>
         </div>
         {loadingProfiles ? (
           <p className="text-xs text-slate-400 py-4">Cargando perfiles...</p>
         ) : (
           <div className="space-y-2">
             {coreProfiles.map(profile => renderProfileCard(profile, expandedCoreId, setExpandedCoreId))}
           </div>
         )}
       </div>

       {/* SECTION 2: SUBPERFILES */}
       <div>
         <div className="flex items-center justify-between mb-4">
           <div className="flex items-center gap-2">
             <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-violet-500 flex items-center justify-center">
               <FlaskConical className="w-4 h-4 text-white" />
             </div>
             <div>
               <h4 className="text-base font-bold text-slate-800">Subperfiles</h4>
               <p className="text-xs text-slate-400">12 subperfiles del catálogo del hospital</p>
             </div>
           </div>
         </div>
         {loadingProfiles ? (
           <p className="text-xs text-slate-400 py-4">Cargando perfiles...</p>
         ) : (
           <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
             {pdfProfiles.map(profile => renderProfileCard(profile, expandedPdfId, setExpandedPdfId))}
           </div>
         )}
       </div>

       {/* SECTION 3: OTROS EXÁMENES */}
       <div>
         <div className="flex items-center gap-2 mb-4">
           <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center">
             <Microscope className="w-4 h-4 text-white" />
           </div>
           <div>
             <h4 className="text-base font-bold text-slate-800">Otros Exámenes</h4>
             <p className="text-xs text-slate-400">Laboratorios individuales — selecciona los que necesites</p>
           </div>
         </div>
         <div className="space-y-2">
           {LAB_SUBCATEGORIES.map(cat => renderLabSubcategory(cat))}
         </div>
       </div>

       {/* SELECTED GROUPS SUMMARY */}
       {referralGroups.length > 0 && (
           <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="border-t-2 border-slate-100 pt-6">
                <h4 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-brand-600" />
                    Resumen de Solicitudes
                </h4>
                <div className="space-y-4">
                    <AnimatePresence>
                    {referralGroups.map((group) => (
                        <motion.div key={group.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
                            className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                            <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex justify-between items-center">
                                <span className="font-bold text-slate-700">{group.pathology}</span>
                                <button type="button" onClick={() => removeGroup(group.id)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50" title="Eliminar grupo">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                            <div className="p-4">
                                {group.exams.length > 0 ? (
                                    <div className="flex flex-wrap gap-2 mb-4">
                                        {group.exams.map(exam => (
                                            <span key={exam} className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm bg-brand-100 text-brand-800 border border-brand-200">
                                                {exam}
                                                <button type="button" onClick={() => removeExamFromGroup(group.id, exam)} className="hover:bg-brand-200 rounded-full p-0.5">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-sm text-slate-400 italic mb-4">Sin exámenes seleccionados.</p>
                                )}
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-1 flex items-center gap-1">
                                        <StickyNote className="w-3 h-3"/> Nota (Opcional)
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200 ml-1">
                                            <Eye className="w-2 h-2" /> Visible
                                        </span>
                                    </label>
                                    <textarea rows={2} value={group.note || ''} onChange={(e) => updateGroupNote(group.id, e.target.value)}
                                        placeholder="Especifique detalles clínicos..."
                                        className="w-full text-sm bg-yellow-50/50 border border-yellow-200 rounded-lg p-2 focus:ring-2 focus:ring-yellow-400 focus:border-transparent placeholder:text-slate-400 text-slate-700" />
                                </div>
                            </div>
                        </motion.div>
                    ))}
                    </AnimatePresence>
                </div>
           </motion.div>
       )}

       {/* RESONANCE & EEG ORDERS */}
       <div className="grid grid-cols-1 gap-6 pt-6 border-t border-slate-100">
            {(resonanceExams.length > 0 || eegExams.length > 0) && (
                <div className="grid grid-cols-1 gap-6">
                    {resonanceExams.length > 0 && (
                        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-slate-50 to-white p-5 shadow-sm space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-indigo-700 font-bold">
                                    <BadgeCheck className="w-5 h-5" />
                                    <h4>Órdenes de Resonancia Magnética</h4>
                                </div>
                                <button type="button" onClick={() => {
                                    if (resonanceExams.length === 0) return;
                                    setValue('resonanceOrders', [...(resonanceOrders || []),
                                        { examName: resonanceExams[0], probableDiagnosis: '', attentionNotes: '', sendResultsTo: 'Oficinas Zona 10' }]);
                                }} className="text-xs font-bold text-indigo-600 hover:text-indigo-700">Agregar orden</button>
                            </div>
                            <div className="space-y-4">
                                {resonanceOrders.map((order: any, index: number) => (
                                    <div key={`res-${index}`} className="bg-white border border-indigo-100 rounded-xl p-4 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs font-bold text-indigo-500 uppercase">Orden #{index + 1}</p>
                                            <button type="button" onClick={() => setValue('resonanceOrders', resonanceOrders.filter((_: any, i: number) => i !== index))}
                                                className="text-[11px] font-bold text-red-500 hover:text-red-600">Eliminar</button>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Tipo de Resonancia</label>
                                                <input list={`resonance-options-${index}`} {...register(`resonanceOrders.${index}.examName`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 bg-white border-indigo-200 focus:ring-indigo-200 focus:border-indigo-500" placeholder="Seleccione o escriba" />
                                                <datalist id={`resonance-options-${index}`}>{resonanceExams.map(exam => <option key={exam} value={exam} />)}</datalist>
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Diagnóstico probable</label>
                                                <input {...register(`resonanceOrders.${index}.probableDiagnosis`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 border-indigo-200 focus:ring-indigo-200 focus:border-indigo-500" placeholder="Diagnóstico probable" />
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Poner especial atención en</label>
                                            <textarea rows={2} {...register(`resonanceOrders.${index}.attentionNotes`)}
                                                className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 border-indigo-200 focus:ring-indigo-200 focus:border-indigo-500" placeholder="Ej: lesiones temporales..." />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {eegExams.length > 0 && (
                        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-slate-50 to-white p-5 shadow-sm space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-emerald-700 font-bold">
                                    <BadgeCheck className="w-5 h-5" />
                                    <h4>Órdenes EEG / Video EEG</h4>
                                </div>
                                <button type="button" onClick={() => {
                                    if (eegExams.length === 0) return;
                                    setValue('eegOrders', [...(eegOrders || []), {
                                        examName: eegExams[0], probableDiagnosis: '', duration: EG_DURATIONS[1],
                                        cctcg: false, cpc: false, cpcSecGeneralizadas: false,
                                        ausencias: false, crisisMioclonicas: false, crisisEstaticas: false,
                                        specialIndications: '', medicatedWith: '',
                                        videoMonitoringHours: '', videoMonitoringSleepDeprivation: 'No',
                                        ictalVideoHours: '', ictalSleepDeprivation: 'No',
                                        spikeDetection64: false, spikeDetection128: false,
                                        spikeDetectionHours: '', p300: false
                                    }]);
                                }} className="text-xs font-bold text-emerald-600 hover:text-emerald-700">Agregar orden</button>
                            </div>
                            <div className="space-y-4">
                                {eegOrders.map((order: any, index: number) => (
                                    <div key={`eeg-${index}`} className="bg-white border border-emerald-100 rounded-xl p-4 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs font-bold text-emerald-500 uppercase">Orden #{index + 1}</p>
                                            <button type="button" onClick={() => setValue('eegOrders', eegOrders.filter((_: any, i: number) => i !== index))}
                                                className="text-[11px] font-bold text-red-500 hover:text-red-600">Eliminar</button>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Tipo de estudio</label>
                                                <input list={`eeg-options-${index}`} {...register(`eegOrders.${index}.examName`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 bg-white border-emerald-200 focus:ring-emerald-200 focus:border-emerald-500" placeholder="Seleccione o escriba" />
                                                <datalist id={`eeg-options-${index}`}>{eegExams.map(exam => <option key={exam} value={exam} />)}</datalist>
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Horas del estudio</label>
                                                <select {...register(`eegOrders.${index}.duration`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 bg-white border-emerald-200 focus:ring-emerald-200 focus:border-emerald-500">
                                                    {EG_DURATIONS.map(d => <option key={d} value={d}>{d}</option>)}
                                                </select>
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Diagnóstico probable</label>
                                                <input {...register(`eegOrders.${index}.probableDiagnosis`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 border-emerald-200 focus:ring-emerald-200 focus:border-emerald-500" placeholder="Diagnóstico probable" />
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                            {[{ key: 'cctcg', label: 'CCTCG' }, { key: 'cpc', label: 'CPC' }, { key: 'cpcSecGeneralizadas', label: 'CPC Sec. Gen.' },
                                              { key: 'ausencias', label: 'Ausencias' }, { key: 'crisisMioclonicas', label: 'Crisis Mioclónicas' }, { key: 'crisisEstaticas', label: 'Crisis Estáticas' }
                                            ].map(item => (
                                                <label key={item.key} className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                                                    <input type="checkbox" {...register(`eegOrders.${index}.${item.key}`)} className="w-4 h-4" />{item.label}
                                                </label>
                                            ))}
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Indicaciones especiales</label>
                                                <textarea rows={2} {...register(`eegOrders.${index}.specialIndications`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 border-emerald-200 focus:ring-emerald-200 focus:border-emerald-500" />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Medicado(a) con</label>
                                                <input {...register(`eegOrders.${index}.medicatedWith`)}
                                                    className="w-full px-3 py-2 rounded-lg border text-sm text-slate-700 focus:outline-none focus:ring-2 border-emerald-200 focus:ring-emerald-200 focus:border-emerald-500" />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* OPTIONAL EXAMS */}
            <div>
               <label className="block text-sm font-bold text-slate-700 mb-3">Exámenes Opcionales</label>
               <div className="space-y-3 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                   {OPTIONAL_EXAMS_TYPES.map(type => {
                       const isChecked = !!selectedOptionals.find(o => o.type === type);
                       return (
                           <motion.div key={type} className={`p-2 rounded-lg border transition-all ${isChecked ? 'bg-brand-50 border-brand-200' : 'border-transparent hover:bg-slate-50'}`}>
                               <div className="flex items-center justify-between">
                                   <div onClick={() => toggleOptionalCategory(type)} className="flex items-center gap-3 cursor-pointer select-none flex-1">
                                       {isChecked ? <CheckSquare className="w-5 h-5 text-brand-600"/> : <Square className="w-5 h-5 text-slate-300"/>}
                                       <span className={`text-sm ${isChecked ? 'font-bold text-brand-800' : 'font-medium text-slate-600'}`}>{type}</span>
                                   </div>
                               </div>
                               {isChecked && type === 'Otros' && (
                                   <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-3 ml-2">
                                       <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1 flex items-center gap-1"><PenTool className="w-3 h-3"/> Especifique exámenes (separar por comas)</label>
                                       <textarea rows={3} value={otherExamsText} onChange={(e) => setOtherExamsText(e.target.value)}
                                           placeholder="Ej: Perfil Hepático, Tiempos de Coagulación..."
                                           className="w-full text-sm p-3 rounded-lg border border-brand-300 focus:ring-2 focus:ring-brand-500 outline-none bg-white text-slate-800 shadow-inner" />
                                   </motion.div>
                               )}
                           </motion.div>
                       );
                   })}
               </div>
            </div>

            {/* GENERAL NOTE */}
            <div>
                 <label className="block text-sm font-bold text-slate-700 mb-2 flex items-center gap-2">
                   <FileText className="w-4 h-4 text-brand-600" /> Nota de Referencia General
                   <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-100 text-yellow-800 border border-yellow-200">
                       <Eye className="w-2.5 h-2.5" /> Visible para el paciente
                   </span>
                 </label>
                 <textarea rows={4} {...register('referralNote')} placeholder="Observaciones generales para cualquier laboratorio..."
                     className="w-full rounded-lg border shadow-sm focus:ring-2 p-3 bg-white text-slate-900 border-slate-300 focus:border-brand-500 focus:ring-brand-200 resize-none" />
             </div>
        </div>

        {/* VALIDATION MODAL */}
        <ExamValidationModal
            open={validationModalOpen}
            onClose={() => {
                setValidationModalOpen(false);
                const allExamsList: string[] = [];
                referralGroups.forEach(group => (group.exams ?? []).forEach(exam => allExamsList.push(exam)));
                const optionalExams = getValues('exams') || [];
                optionalExams.forEach((exam: string) => allExamsList.push(exam));
                const unique = Array.from(new Set(allExamsList));
                const sig = [
                    unique.some(exam => normalizeText(exam).includes('resonancia')),
                    unique.some(exam => {
                        const norm = normalizeText(exam).replace(/[^a-z0-9]/g, '');
                        return norm.includes('eeg') || norm.includes('electroencefalograma')
                            || norm.includes('videoencefalograma') || norm.includes('videoeeg');
                    }),
                    unique.some(exam => normalizeText(exam).includes('evaluacion emocional')),
                ].join(',');
                setDismissedExamSignature(sig);
            }}
            referralGroups={referralGroups}
            resonanceOrders={resonanceOrders}
            eegOrders={eegOrders}
            emotionalEvaluationSelections={emotionalEvaluationSelections}
        />
    </motion.div>
  );
};
