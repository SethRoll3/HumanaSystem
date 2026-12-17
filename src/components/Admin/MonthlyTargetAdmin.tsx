import * as React from 'react';
import { useState, useEffect } from 'react';
import { Target, Save, Loader2, CheckCircle, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { monthlyTargetService } from '../../services/monthlyTargetService';
import { AnnualBusinessGoals, UserProfile } from '../../types';
import { businessGoalsService } from '../../services/businessGoalsService';
import { validateAnnualGoalValues } from '../../utils/businessGoals';

type AnnualBusinessGoalsForm = {
  [Key in keyof Omit<AnnualBusinessGoals, 'id' | 'year' | 'updatedAt' | 'updatedBy'>]: string;
};

const EMPTY_ANNUAL_GOALS: AnnualBusinessGoalsForm = {
  firstConsultations: '',
  targetConsultations: '',
  pharmacyUnits: '',
  pharmacyRevenue: '',
  pharmacyMarginPercent: '',
  diagnosticUnits: '',
  diagnosticRevenue: '',
  diagnosticMarginPercent: '',
};

interface MonthlyTargetAdminProps {
  currentUser: UserProfile;
}

export const MonthlyTargetAdmin: React.FC<MonthlyTargetAdminProps> = ({ currentUser }) => {
  const [currentYM, setCurrentYM] = useState(() =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }).substring(0, 7)
  );
  const [targetPercent, setTargetPercent] = useState<string>('');
  const [existingTarget, setExistingTarget] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastUpdatedBy, setLastUpdatedBy] = useState('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [businessGoalYear, setBusinessGoalYear] = useState(() => new Date().getFullYear());
  const [annualGoals, setAnnualGoals] = useState<AnnualBusinessGoalsForm>(EMPTY_ANNUAL_GOALS);
  const [annualGoalsLoaded, setAnnualGoalsLoaded] = useState(false);
  const [annualGoalsSaving, setAnnualGoalsSaving] = useState(false);
  const [annualGoalsUpdatedBy, setAnnualGoalsUpdatedBy] = useState('');
  const [annualGoalsUpdatedAt, setAnnualGoalsUpdatedAt] = useState<number | null>(null);

  const loadTarget = async (ym: string) => {
    setLoading(true);
    try {
      const t = await monthlyTargetService.get(ym);
      if (t) {
        setTargetPercent(String(t.targetPercent));
        setExistingTarget(t.targetPercent);
        setLastUpdatedBy(t.updatedBy || '');
        setLastUpdatedAt(t.updatedAt || null);
      } else {
        setTargetPercent('');
        setExistingTarget(null);
        setLastUpdatedBy('');
        setLastUpdatedAt(null);
      }
    } catch (e) {
      console.error('Error loading monthly target:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTarget(currentYM);
  }, [currentYM]);

  useEffect(() => {
    let cancelled = false;
    setAnnualGoalsLoaded(false);
    businessGoalsService.get(businessGoalYear).then(goals => {
      if (cancelled) return;
      setAnnualGoals(goals ? {
        firstConsultations: String(goals.firstConsultations),
        targetConsultations: String(goals.targetConsultations),
        pharmacyUnits: String(goals.pharmacyUnits),
        pharmacyRevenue: String(goals.pharmacyRevenue),
        pharmacyMarginPercent: String(goals.pharmacyMarginPercent),
        diagnosticUnits: String(goals.diagnosticUnits),
        diagnosticRevenue: String(goals.diagnosticRevenue),
        diagnosticMarginPercent: String(goals.diagnosticMarginPercent),
      } : EMPTY_ANNUAL_GOALS);
      setAnnualGoalsUpdatedBy(goals?.updatedBy || '');
      setAnnualGoalsUpdatedAt(goals?.updatedAt || null);
      setAnnualGoalsLoaded(true);
    }).catch(error => {
      console.error('Error loading annual business goals:', error);
      if (!cancelled) {
        toast.error('No se pudieron cargar las metas anuales');
        setAnnualGoalsLoaded(true);
      }
    });
    return () => { cancelled = true; };
  }, [businessGoalYear]);

  const handleSave = async () => {
    const value = parseFloat(targetPercent);
    if (isNaN(value) || value < 0 || value > 100) {
      toast.error('Ingrese un porcentaje válido entre 0 y 100');
      return;
    }
    setSaving(true);
    try {
      await monthlyTargetService.set(currentYM, value, currentUser.name);
      toast.success(`Meta de ${currentYM} guardada: ${value}%`);
      await loadTarget(currentYM);
    } catch (e) {
      console.error('Error saving monthly target:', e);
      toast.error('Error al guardar la meta del mes');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAnnualGoals = async () => {
    const entries = Object.entries(annualGoals) as Array<[keyof AnnualBusinessGoalsForm, string]>;
    if (entries.some(([, value]) => value.trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) {
      toast.error('Complete todas las metas con valores iguales o mayores que cero');
      return;
    }
    const goalValues = {
      firstConsultations: Number(annualGoals.firstConsultations),
      targetConsultations: Number(annualGoals.targetConsultations),
      pharmacyUnits: Number(annualGoals.pharmacyUnits),
      pharmacyRevenue: Number(annualGoals.pharmacyRevenue),
      pharmacyMarginPercent: Number(annualGoals.pharmacyMarginPercent),
      diagnosticUnits: Number(annualGoals.diagnosticUnits),
      diagnosticRevenue: Number(annualGoals.diagnosticRevenue),
      diagnosticMarginPercent: Number(annualGoals.diagnosticMarginPercent),
    };
    const validationError = validateAnnualGoalValues(goalValues);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    setAnnualGoalsSaving(true);
    try {
      await businessGoalsService.set({
        year: businessGoalYear,
        ...goalValues,
      }, currentUser.name);
      setAnnualGoalsUpdatedBy(currentUser.name);
      setAnnualGoalsUpdatedAt(Date.now());
      toast.success(`Metas de ${businessGoalYear} guardadas`);
    } catch (error) {
      console.error('Error saving annual business goals:', error);
      toast.error(error instanceof Error ? error.message : 'No se pudieron guardar las metas anuales');
    } finally {
      setAnnualGoalsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Target className="w-5 h-5 text-brand-500" /> Metas del Mes
        </h3>
        <p className="text-base text-slate-500">
          Configure el objetivo mensual (%) de recetas para las especialidades objetivo y el total.
          Esta meta se muestra en el Dashboard de Reportes.
        </p>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b bg-gradient-to-r from-brand-50 to-emerald-50">
          <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
            <Target className="w-4 h-4 text-brand-600" /> Meta mensual de consultas con receta (%)
          </h4>
          <p className="text-sm text-slate-500 mt-0.5">
            El objetivo es alcanzar al menos este porcentaje de consultas con receta en el mes.
          </p>
        </div>
        <div className="p-6 space-y-5">
          <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">
              Mes de la meta
            </label>
            <input
              type="month"
              value={currentYM}
              onChange={e => setCurrentYM(e.target.value)}
              className="px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">
              Porcentaje objetivo (0-100)
            </label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={targetPercent}
                onChange={e => setTargetPercent(e.target.value)}
                placeholder="Ej: 95"
                className="flex-1 px-4 py-3 rounded-xl border border-slate-200 text-lg font-bold text-slate-700 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition"
              />
              <span className="text-2xl font-bold text-slate-400">%</span>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div>
              {existingTarget !== null ? (
                <div className="flex items-center gap-2 text-emerald-700 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-100">
                  <CheckCircle className="w-4 h-4" />
                  <div>
                    <p className="text-xs font-bold">
                      Meta actual de {currentYM}: {existingTarget}%
                    </p>
                    {lastUpdatedBy && (
                      <p className="text-[10px] text-emerald-600">
                        Última edición: {lastUpdatedBy}
                        {lastUpdatedAt ? ` — ${new Date(lastUpdatedAt).toLocaleString('es-GT', { timeZone: 'America/Guatemala' })}` : ''}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-amber-700 bg-amber-50 px-3 py-2 rounded-xl border border-amber-100">
                  <AlertTriangle className="w-4 h-4" />
                  <p className="text-xs font-bold">
                    Sin meta configurada para {currentYM}. El reporte mostrará "Sin meta del mes".
                  </p>
                </div>
              )}
            </div>
            <button
              onClick={handleSave}
              disabled={saving || !targetPercent}
              className="px-6 py-3 bg-brand-600 text-white rounded-xl text-sm font-bold hover:bg-brand-700 transition shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Guardando...' : 'Guardar Meta'}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b bg-gradient-to-r from-indigo-50 to-emerald-50">
          <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
            <Target className="w-4 h-4 text-indigo-600" /> Metas anuales del negocio
          </h4>
          <p className="text-sm text-slate-600 mt-1">
            Ingrese cantidades y montos anuales (por ejemplo, 555 consultas). Los reportes calcularán automáticamente el porcentaje de cumplimiento. El sistema distribuye las metas por días laborables: lunes a viernes cuentan 1, sábado 0.5 y domingo 0.
          </p>
        </div>
        <div className="p-6 space-y-5">
          <div className="max-w-xs">
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Año de las metas</label>
            <input
              type="number"
              min={2000}
              max={2200}
              value={businessGoalYear}
              onChange={e => setBusinessGoalYear(Number(e.target.value))}
              className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-700"
            />
          </div>
          {!annualGoalsLoaded ? (
            <p className="text-sm text-slate-500">Cargando metas guardadas...</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {([
                ['firstConsultations', 'Primeras consultas · todas las especialidades', 'consultas/año'],
                ['targetConsultations', 'Consultas de especialidades objetivo', 'consultas/año'],
                ['pharmacyUnits', 'Ventas de farmacia · unidades', 'unidades/año'],
                ['pharmacyRevenue', 'Ventas de farmacia · valor sin IVA', 'Q/año'],
                ['pharmacyMarginPercent', 'Margen de farmacia', '%'],
                ['diagnosticUnits', 'Exámenes diagnósticos · unidades', 'unidades/año'],
                ['diagnosticRevenue', 'Ventas de exámenes · valor sin IVA', 'Q/año'],
                ['diagnosticMarginPercent', 'Margen de exámenes diagnósticos', '%'],
              ] as Array<[keyof AnnualBusinessGoalsForm, string, string]>).map(([key, label, suffix]) => (
                <label key={key} className="block">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2 block">{label}</span>
                  <span className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 focus-within:ring-2 focus-within:ring-brand-400">
                    <input
                      type="number"
                      min={0}
                      max={suffix === '%' ? 100 : undefined}
                      step={suffix.includes('consultas') || suffix.includes('unidades') ? 1 : suffix === '%' ? 0.1 : 0.01}
                      required
                      value={annualGoals[key]}
                      onChange={e => setAnnualGoals(current => ({ ...current, [key]: e.target.value }))}
                      placeholder={key === 'firstConsultations' || key === 'targetConsultations' ? 'Ej. 555' : 'Ingrese la meta anual'}
                      className="min-w-0 flex-1 outline-none text-sm font-bold text-slate-800"
                    />
                    <span className="shrink-0 text-xs font-semibold text-slate-400">{suffix}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              {annualGoalsUpdatedBy ? `Actualizado por ${annualGoalsUpdatedBy}${annualGoalsUpdatedAt ? ` · ${new Date(annualGoalsUpdatedAt).toLocaleString('es-GT', { timeZone: 'America/Guatemala' })}` : ''}` : `Aún no hay metas guardadas para ${businessGoalYear}.`}
            </p>
            <button
              onClick={handleSaveAnnualGoals}
              disabled={!annualGoalsLoaded || annualGoalsSaving}
              className="px-6 py-3 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 transition shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {annualGoalsSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {annualGoalsSaving ? 'Guardando...' : 'Guardar metas anuales'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
