import * as React from 'react';
import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useFormContext } from 'react-hook-form';
import { CheckCircle2, X, AlertTriangle, Brain, Heart, ClipboardCheck, Lock, Microscope, Plus, Trash2 } from 'lucide-react';
import { ReferralGroup, ResonanceOrder, EegOrder } from '../../types';

interface ExamValidationModalProps {
    open: boolean;
    onClose: () => void;
    referralGroups: ReferralGroup[];
    resonanceOrders: ResonanceOrder[];
    eegOrders: EegOrder[];
    emotionalEvaluationSelections: string[];
    pathologyNames?: { name: string; normalizedKey: string }[];
}

import { EG_DURATIONS } from '../../constants';
const EMOTIONAL_SPECIALTIES = ['Psiquiatria', 'Psicologia', 'Neuropsicologia'];
const normalizeText = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const isFilled = (v: any) => typeof v === 'string' && v.trim().length > 0;
const newOrderId = () => (globalThis.crypto?.randomUUID?.() || `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

type Step = 'overview' | 'resonance' | 'eeg' | 'emotional' | 'review';
interface StepDescriptor { id: Step; label: string; icon: React.ReactNode; available: boolean; }

export const ExamValidationModal: React.FC<ExamValidationModalProps> = ({
    open, onClose, referralGroups, resonanceOrders, eegOrders, emotionalEvaluationSelections,
}) => {
    const { setValue } = useFormContext();
    const [activeStep, setActiveStep] = useState<Step>('overview');
    const hasResonance = resonanceOrders.length > 0;
    const hasEeg = eegOrders.length > 0;
    const emotionalExam = referralGroups.flatMap(g => g.exams ?? []).find(e => normalizeText(e).includes('evaluacion emocional'));
    const hasEmotional = !!emotionalExam;

    const allSteps: StepDescriptor[] = [
        { id: 'overview', label: 'Resumen', icon: <ClipboardCheck className="w-4 h-4" />, available: true },
        { id: 'resonance', label: 'Resonancia', icon: <Brain className="w-4 h-4" />, available: hasResonance },
        { id: 'eeg', label: 'EEG', icon: <Microscope className="w-4 h-4" />, available: hasEeg },
        { id: 'emotional', label: 'Eval. Emocional', icon: <Heart className="w-4 h-4" />, available: hasEmotional },
        { id: 'review', label: 'Confirmar', icon: <CheckCircle2 className="w-4 h-4" />, available: true },
    ];
    const steps = allSteps.filter(s => s.available);
    const availableSteps = steps.map(s => s.id);
    const currentStepIndex = availableSteps.indexOf(activeStep);

    const resonanceCompletion = useMemo(() => {
        if (!hasResonance) return { complete: true, total: 0, done: 0 };
        const total = resonanceOrders.length;
        const done = resonanceOrders.filter(o => isFilled(o.probableDiagnosis)).length;
        return { complete: done === total, total, done };
    }, [hasResonance, resonanceOrders]);

    const eegCompletion = useMemo(() => {
        if (!hasEeg) return { complete: true, total: 0, done: 0 };
        const total = eegOrders.length;
        const done = eegOrders.filter(o => isFilled(o.probableDiagnosis) && isFilled(o.duration)).length;
        return { complete: done === total, total, done };
    }, [hasEeg, eegOrders]);

    const emotionalCompletion = useMemo(() => {
        if (!hasEmotional) return { complete: true };
        return { complete: emotionalEvaluationSelections.length > 0 };
    }, [hasEmotional, emotionalEvaluationSelections]);

    const allComplete = resonanceCompletion.complete && eegCompletion.complete && emotionalCompletion.complete;

    useEffect(() => { if (open) setActiveStep('overview'); }, [open]);
    if (!open) return null;

    const goToStep = (step: Step) => { if (availableSteps.includes(step)) setActiveStep(step); };
    const goNext = () => { const n = currentStepIndex + 1; if (n < availableSteps.length) setActiveStep(availableSteps[n]); };
    const goPrev = () => { const p = currentStepIndex - 1; if (p >= 0) setActiveStep(availableSteps[p]); };
    const handleClose = () => { if (allComplete) onClose(); };

    const updateResonanceOrder = (idx: number, field: keyof ResonanceOrder, value: string) => {
        const next = [...resonanceOrders]; next[idx] = { ...next[idx], [field]: value };
        setValue('resonanceOrders', next, { shouldDirty: true });
    };
    const addResonanceOrder = () => {
        const next: ResonanceOrder[] = [...resonanceOrders, { id: newOrderId(), examName: resonanceOrders[0]?.examName || 'Resonancia Magnetica', probableDiagnosis: '', attentionNotes: '', sendResultsTo: 'Oficinas Zona 10' }];
        setValue('resonanceOrders', next, { shouldDirty: true });
    };
    const removeResonanceOrder = (idx: number) => { setValue('resonanceOrders', resonanceOrders.filter((_, i) => i !== idx), { shouldDirty: true }); };

    const updateEegOrder = (idx: number, field: keyof EegOrder, value: any) => {
        const next = [...eegOrders]; next[idx] = { ...next[idx], [field]: value };
        setValue('eegOrders', next, { shouldDirty: true });
    };
    const addEegOrder = () => {
        const next: EegOrder[] = [...eegOrders, { id: newOrderId(), examName: eegOrders[0]?.examName || 'EEG', probableDiagnosis: '', duration: EG_DURATIONS[1], cctcg: false, cpc: false, cpcSecGeneralizadas: false, ausencias: false, crisisMioclonicas: false, crisisEstaticas: false, specialIndications: '', medicatedWith: '', videoMonitoringHours: '', videoMonitoringSleepDeprivation: 'No', ictalVideoHours: '', ictalSleepDeprivation: 'No', spikeDetection64: false, spikeDetection128: false, spikeDetectionHours: '', p300: false }];
        setValue('eegOrders', next, { shouldDirty: true });
    };
    const removeEegOrder = (idx: number) => { setValue('eegOrders', eegOrders.filter((_, i) => i !== idx), { shouldDirty: true }); };

    const toggleEmotional = (specialty: string) => {
        const current = new Set(emotionalEvaluationSelections);
        if (current.has(specialty)) current.delete(specialty); else current.add(specialty);
        setValue('emotionalEvaluationSelections', Array.from(current), { shouldDirty: true });
    };

    return (
        <AnimatePresence>
            {open && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
                    <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">

                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-indigo-50 rounded-lg"><ClipboardCheck className="w-5 h-5 text-indigo-600" /></div>
                                <div>
                                    <h2 className="text-lg font-semibold text-gray-900">Validar Exámenes</h2>
                                    <p className="text-xs text-gray-500">Complete la información requerida para cada examen</p>
                                </div>
                            </div>
                            <button onClick={handleClose} className={`p-2 rounded-lg transition-colors ${allComplete ? 'hover:bg-red-50 text-gray-400 hover:text-red-500' : 'text-gray-300 cursor-not-allowed'}`}>
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Step indicators */}
                        <div className="flex items-center gap-1 px-6 py-3 bg-gray-50 border-b border-gray-100">
                            {steps.map((step, i) => {
                                const isActive = activeStep === step.id;
                                const isPast = i < currentStepIndex;
                                return (
                                    <React.Fragment key={step.id}>
                                        {i > 0 && <div className={`h-px flex-1 max-w-4 ${isPast ? 'bg-indigo-300' : 'bg-gray-200'}`} />}
                                        <button onClick={() => goToStep(step.id)}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap
                                                ${isActive ? 'bg-indigo-600 text-white shadow-sm' : isPast ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                                            {isPast ? <CheckCircle2 className="w-3.5 h-3.5" /> : step.icon}
                                            <span>{step.label}</span>
                                        </button>
                                    </React.Fragment>
                                );
                            })}
                        </div>

                        {/* Step content */}
                        <div className="flex-1 overflow-y-auto px-6 py-5">
                            <AnimatePresence mode="wait">
                                {activeStep === 'overview' && (
                                    <motion.div key="overview" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                                        <h3 className="text-sm font-semibold text-gray-800 mb-4">Resumen de exámenes</h3>
                                        <div className="space-y-3">
                                            {hasResonance && (
                                                <div onClick={() => goToStep('resonance')}
                                                    className={`flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all hover:shadow-md ${resonanceCompletion.complete ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                                                    <div className="flex items-center gap-3">
                                                        <Brain className="w-5 h-5 text-indigo-500" />
                                                        <div><p className="font-medium text-gray-900">Resonancia Magnética</p><p className="text-xs text-gray-500 mt-0.5">Diagnóstico probable requerido para {resonanceCompletion.done}/{resonanceCompletion.total} orden(es)</p></div>
                                                    </div>
                                                    {resonanceCompletion.complete ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
                                                </div>
                                            )}
                                            {hasEeg && (
                                                <div onClick={() => goToStep('eeg')}
                                                    className={`flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all hover:shadow-md ${eegCompletion.complete ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                                                    <div className="flex items-center gap-3">
                                                        <Microscope className="w-5 h-5 text-purple-500" />
                                                        <div><p className="font-medium text-gray-900">EEG</p><p className="text-xs text-gray-500 mt-0.5">Diagnóstico + duración requerida para {eegCompletion.done}/{eegCompletion.total} estudio(s)</p></div>
                                                    </div>
                                                    {eegCompletion.complete ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
                                                </div>
                                            )}
                                            {hasEmotional && (
                                                <div onClick={() => goToStep('emotional')}
                                                    className={`flex items-center justify-between p-4 rounded-xl border-2 cursor-pointer transition-all hover:shadow-md ${emotionalCompletion.complete ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                                                    <div className="flex items-center gap-3">
                                                        <Heart className="w-5 h-5 text-rose-500" />
                                                        <div><p className="font-medium text-gray-900">Evaluación Emocional</p><p className="text-xs text-gray-500 mt-0.5">Seleccionar especialidad referente</p></div>
                                                    </div>
                                                    {emotionalCompletion.complete ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
                                                </div>
                                            )}
                                        </div>
                                    </motion.div>
                                )}

                                {activeStep === 'resonance' && (
                                    <motion.div key="resonance" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                                        <h3 className="text-sm font-semibold text-gray-800 mb-1">Órdenes de Resonancia Magnética</h3>
                                        <p className="text-xs text-gray-500 mb-4">Ingrese el diagnóstico probable para cada orden</p>
                                        <div className="space-y-4">
                                            {resonanceOrders.map((order, idx) => (
                                                <div key={idx} className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                                                    <div className="flex items-center justify-between">
                                                        <p className="text-sm font-medium text-gray-700">Orden #{idx + 1}: {order.examName}</p>
                                                        {resonanceOrders.length > 1 && (
                                                            <button onClick={() => removeResonanceOrder(idx)} className="p-1 hover:bg-red-100 rounded text-red-400 hover:text-red-600 transition-colors">
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-medium text-gray-600 mb-1">Diagnóstico Probable *</label>
                                                        <input type="text" value={order.probableDiagnosis}
                                                            onChange={e => updateResonanceOrder(idx, 'probableDiagnosis', e.target.value)}
                                                            placeholder="Ej: Hernia disco lumbar L4-L5"
                                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-medium text-gray-600 mb-1">Indicaciones especiales / Notas</label>
                                                        <textarea value={order.attentionNotes}
                                                            onChange={e => updateResonanceOrder(idx, 'attentionNotes', e.target.value)}
                                                            placeholder="Indicaciones adicionales (opcional)"
                                                            rows={2}
                                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none" />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <button onClick={addResonanceOrder}
                                            className="mt-3 flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800 font-medium transition-colors">
                                            <Plus className="w-4 h-4" /> Agregar otra orden
                                        </button>
                                    </motion.div>
                                )}

                                {activeStep === 'eeg' && (
                                    <motion.div key="eeg" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                                        <h3 className="text-sm font-semibold text-gray-800 mb-1">Órdenes de EEG</h3>
                                        <p className="text-xs text-gray-500 mb-4">Complete diagnóstico probable y duración del estudio</p>
                                        <div className="space-y-4">
                                            {eegOrders.map((order, idx) => {
                                                const diagFilled = isFilled(order.probableDiagnosis);
                                                const durFilled = isFilled(order.duration);
                                                const orderComplete = diagFilled && durFilled;
                                                return (
                                                    <div key={idx} className={`p-4 rounded-xl border-2 space-y-3 transition-colors ${orderComplete ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-2">
                                                                <p className="text-sm font-medium text-gray-700">Estudio #{idx + 1}: {order.examName}</p>
                                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${orderComplete ? 'bg-emerald-200 text-emerald-800' : 'bg-amber-200 text-amber-800'}`}>
                                                                    {orderComplete ? 'COMPLETO' : 'INCOMPLETO'}
                                                                </span>
                                                            </div>
                                                            {eegOrders.length > 1 && (
                                                                <button onClick={() => removeEegOrder(idx)} className="p-1 hover:bg-red-100 rounded text-red-400 hover:text-red-600 transition-colors">
                                                                    <Trash2 className="w-4 h-4" />
                                                                </button>
                                                            )}
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                            <div>
                                                                <label className="block text-xs font-medium text-gray-600 mb-1">Diagnóstico Probable *</label>
                                                                <input type="text" value={order.probableDiagnosis}
                                                                    onChange={e => updateEegOrder(idx, 'probableDiagnosis', e.target.value)}
                                                                    placeholder="Ej: Crisis epiléptica focal"
                                                                    className={`w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 ${diagFilled ? 'border-emerald-300 bg-white' : 'border-amber-300 bg-white'}`} />
                                                            </div>
                                                            <div>
                                                                <label className="block text-xs font-medium text-gray-600 mb-1">Duración del Estudio *</label>
                                                                <select value={order.duration || ''} onChange={e => updateEegOrder(idx, 'duration', e.target.value)}
                                                                    className={`w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 ${durFilled ? 'border-emerald-300 bg-white' : 'border-amber-300 bg-white'}`}>
                                                                    <option value="">Seleccionar...</option>
                                                                    {EG_DURATIONS.map(d => <option key={d} value={d}>{d}</option>)}
                                                                </select>
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-medium text-gray-600 mb-2">Indicaciones Especiales</label>
                                                            <div className="flex flex-wrap gap-2">
                                                                {[
                                                                    { key: 'cctcg', label: 'CCTCG' }, { key: 'cpc', label: 'CPC' },
                                                                    { key: 'cpcSecGeneralizadas', label: 'CPC sec. Generalizadas' }, { key: 'ausencias', label: 'Ausencias' },
                                                                    { key: 'crisisMioclonicas', label: 'Crisis Mioclónicas' }, { key: 'crisisEstaticas', label: 'Crisis Estáticas' },
                                                                ].map(item => (
                                                                    <button key={item.key} onClick={() => updateEegOrder(idx, item.key as keyof EegOrder, !order[item.key as keyof EegOrder])}
                                                                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${order[item.key as keyof EegOrder] ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                                                                        {item.label}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                            <div>
                                                                <label className="block text-xs font-medium text-gray-600 mb-1">Indicaciones especiales</label>
                                                                <input type="text" value={order.specialIndications}
                                                                    onChange={e => updateEegOrder(idx, 'specialIndications', e.target.value)}
                                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500" placeholder="Opcional" />
                                                            </div>
                                                            <div>
                                                                <label className="block text-xs font-medium text-gray-600 mb-1">Medicado con</label>
                                                                <input type="text" value={order.medicatedWith}
                                                                    onChange={e => updateEegOrder(idx, 'medicatedWith', e.target.value)}
                                                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500" placeholder="Opcional" />
                                                            </div>
                                                        </div>
                                                        {/* Video monitoring section */}
                                                        <div className="border-t border-gray-200 pt-3 mt-3">
                                                            <p className="text-xs font-semibold text-gray-700 mb-2">Monitoreo con Video</p>
                                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                                <div>
                                                                    <label className="block text-xs text-gray-600 mb-1">Horas</label>
                                                                    <input type="text" value={order.videoMonitoringHours}
                                                                        onChange={e => updateEegOrder(idx, 'videoMonitoringHours', e.target.value)}
                                                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500" placeholder="Ej: 24" />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-xs text-gray-600 mb-1">Privación de Sueño</label>
                                                                    <select value={order.videoMonitoringSleepDeprivation} onChange={e => updateEegOrder(idx, 'videoMonitoringSleepDeprivation', e.target.value)}
                                                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500">
                                                                        <option>No</option><option>Sí</option>
                                                                    </select>
                                                                </div>
                                                                <div className="flex items-end gap-2">
                                                                    <button onClick={() => updateEegOrder(idx, 'spikeDetection64', !order.spikeDetection64)}
                                                                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${order.spikeDetection64 ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                                                                        Spike Detection 64
                                                                    </button>
                                                                    <button onClick={() => updateEegOrder(idx, 'spikeDetection128', !order.spikeDetection128)}
                                                                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${order.spikeDetection128 ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                                                                        Spike Detection 128
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        <button onClick={addEegOrder}
                                            className="mt-3 flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800 font-medium transition-colors">
                                            <Plus className="w-4 h-4" /> Agregar otro estudio EEG
                                        </button>
                                    </motion.div>
                                )}

                                {activeStep === 'emotional' && (
                                    <motion.div key="emotional" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                                        <h3 className="text-sm font-semibold text-gray-800 mb-1">Evaluación Emocional</h3>
                                        <p className="text-xs text-gray-500 mb-4">Seleccione la(s) especialidad(es) de referencia</p>
                                        <div className="flex flex-wrap gap-3">
                                            {EMOTIONAL_SPECIALTIES.map(s => {
                                                const selected = emotionalEvaluationSelections.includes(s);
                                                return (
                                                    <button key={s} onClick={() => toggleEmotional(s)}
                                                        className={`px-4 py-3 rounded-xl border-2 font-medium text-sm transition-all ${selected ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'}`}>
                                                        {selected && <CheckCircle2 className="w-4 h-4 inline mr-1.5" />}
                                                        {s}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </motion.div>
                                )}

                                {activeStep === 'review' && (
                                    <motion.div key="review" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                                        <h3 className="text-sm font-semibold text-gray-800 mb-4">Confirmación Final</h3>
                                        <div className="space-y-2 mb-6">
                                            {hasResonance && (
                                                <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                                                    <Brain className="w-5 h-5 text-indigo-500 shrink-0" />
                                                    <div className="flex-1">
                                                        <p className="text-sm font-medium text-gray-800">Resonancia Magnética</p>
                                                        <p className="text-xs text-gray-500">{resonanceCompletion.done}/{resonanceCompletion.total} órdenes con diagnóstico</p>
                                                    </div>
                                                    {resonanceCompletion.complete ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
                                                </div>
                                            )}
                                            {hasEeg && (
                                                <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                                                    <Microscope className="w-5 h-5 text-purple-500 shrink-0" />
                                                    <div className="flex-1">
                                                        <p className="text-sm font-medium text-gray-800">EEG</p>
                                                        <p className="text-xs text-gray-500">{eegCompletion.done}/{eegCompletion.total} estudios completados</p>
                                                    </div>
                                                    {eegCompletion.complete ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
                                                </div>
                                            )}
                                            {hasEmotional && (
                                                <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                                                    <Heart className="w-5 h-5 text-rose-500 shrink-0" />
                                                    <div className="flex-1">
                                                        <p className="text-sm font-medium text-gray-800">Evaluación Emocional</p>
                                                        <p className="text-xs text-gray-500">{emotionalEvaluationSelections.length} especialidad(es) seleccionada(s)</p>
                                                    </div>
                                                    {emotionalCompletion.complete ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-amber-500" />}
                                                </div>
                                            )}
                                        </div>
                                        {!allComplete && (
                                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2">
                                                <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                                                <p className="text-xs text-amber-700">Hay exámenes con información pendiente. Regrese a cada paso para completarlos.</p>
                                            </div>
                                        )}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50">
                            <button onClick={goPrev} disabled={currentStepIndex <= 0}
                                className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                                Anterior
                            </button>
                            <div className="flex items-center gap-2">
                                {currentStepIndex < availableSteps.length - 1 ? (
                                    <button onClick={goNext}
                                        className="px-5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors shadow-sm">
                                        Siguiente
                                    </button>
                                ) : (
                                    <button onClick={handleClose} disabled={!allComplete}
                                        className={`px-5 py-2 text-sm font-medium rounded-lg shadow-sm transition-all flex items-center gap-2 ${allComplete ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}>
                                        <Lock className="w-4 h-4" />
                                        {allComplete ? 'Cerrar y Guardar' : 'Complete todos los campos'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};
