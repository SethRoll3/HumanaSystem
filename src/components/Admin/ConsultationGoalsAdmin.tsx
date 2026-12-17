import React, { useState, useEffect, useMemo } from 'react';
import { Target, Save, Loader2, ChevronLeft, ChevronRight, Calendar, Pencil, Check } from 'lucide-react';
import { toast } from 'sonner';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { AnnualConsultationGoals, Consultation } from '../../types';
import {
  consultationGoalsService,
  createEmptyGoals,
  MONTHS,
} from '../../services/consultationGoalsService';
import { analyzeConsultationCounts } from '../../utils/consultationAnalytics';

interface ConsultationGoalsAdminProps {
  currentUser: { name: string };
}

export const ConsultationGoalsAdmin: React.FC<ConsultationGoalsAdminProps> = ({ currentUser }) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [goals, setGoals] = useState<AnnualConsultationGoals>(createEmptyGoals(currentYear));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'primeraConsulta' | 'reconsulta'>('primeraConsulta');
  const [editingGoals, setEditingGoals] = useState(false);
  const [consultations, setConsultations] = useState<Consultation[]>([]);

  // Cargar metas del año seleccionado
  useEffect(() => {
    setLoading(true);
    consultationGoalsService.get(selectedYear)
      .then(loaded => setGoals(loaded || createEmptyGoals(selectedYear)))
      .catch(() => {
        toast.error('No se pudieron cargar las metas');
        setGoals(createEmptyGoals(selectedYear));
      })
      .finally(() => setLoading(false));
  }, [selectedYear]);

  // Cargar consultas del año para auto-llenar datos reales
  useEffect(() => {
    const startOfYear = new Date(selectedYear, 0, 1).getTime();
    const endOfYear = new Date(selectedYear, 11, 31, 23, 59, 59, 999).getTime();
    const q = query(
      collection(db, 'consultations'),
      where('date', '>=', startOfYear),
      where('date', '<=', endOfYear)
    );
    getDocs(q)
      .then(snapshot => {
        setConsultations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Consultation));
      })
      .catch(() => setConsultations([]));
  }, [selectedYear]);

  // Datos reales analizados del sistema
  const realCounts = useMemo(() => analyzeConsultationCounts(consultations, selectedYear), [consultations, selectedYear]);

  const isYearValid = (year: number) => year >= currentYear;

  const handleYearChange = (delta: number) => {
    const newYear = selectedYear + delta;
    if (!isYearValid(newYear)) {
      toast.error('Solo puede configurar metas del año actual o años futuros');
      return;
    }
    setEditingGoals(false);
    setSelectedYear(newYear);
  };

  // Actualizar meta (total) para un mes
  const updateGoalTotal = (typeKey: 'primeraConsulta' | 'reconsulta', monthIndex: number, value: string) => {
    const numValue = value === '' ? 0 : Math.max(0, parseFloat(value) || 0);
    setGoals(prev => {
      const newGoals = { ...prev };
      const typeData = { ...newGoals[typeKey] };
      const newTotal = [...typeData.total];
      newTotal[monthIndex] = numValue;
      typeData.total = newTotal;
      newGoals[typeKey] = typeData;
      return newGoals;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await consultationGoalsService.set(goals, currentUser.name);
      toast.success(`Metas de ${selectedYear} guardadas correctamente`);
      setEditingGoals(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudieron guardar las metas');
    } finally {
      setSaving(false);
    }
  };

  const currentTypeData = goals[activeTab];
  const realTypeData = realCounts[activeTab];

  // Calcular totales de especialidades por mes (datos reales auto-llenados)
  const specialtyTotalsByMonth = useMemo(() => {
    const totals = new Array(12).fill(0);
    realTypeData.specialties.forEach(sp => {
      sp.monthlyCounts.forEach((v, i) => { totals[i] += v; });
    });
    return totals;
  }, [realTypeData]);

  return (
    <div className="space-y-6">
      {/* Header con botón Editar Metas ARRIBA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Target className="w-6 h-6 text-brand-500" />
            Metas de Consulta por Especialidad
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Las especialidades se auto-llenan con datos reales. Edite las metas mensuales con el botón superior.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Selector de año */}
          <button
            onClick={() => handleYearChange(-1)}
            disabled={!isYearValid(selectedYear - 1)}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
            <Calendar className="w-5 h-5 text-slate-500" />
            <span className="text-xl font-bold text-slate-800">{selectedYear}</span>
          </div>
          <button
            onClick={() => handleYearChange(1)}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* BOTÓN EDITAR METAS */}
          {!editingGoals ? (
            <button
              onClick={() => setEditingGoals(true)}
              className="px-5 py-2.5 bg-brand-600 text-white rounded-xl font-bold hover:bg-brand-700 flex items-center gap-2"
            >
              <Pencil className="w-4 h-4" />
              Editar Metas
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => { setEditingGoals(false); }}
                className="px-4 py-2.5 bg-slate-200 text-slate-700 rounded-xl font-bold hover:bg-slate-300"
              >
                Cancelar
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Guardar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        {(['primeraConsulta', 'reconsulta'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-6 py-3 font-bold text-sm border-b-2 transition-colors ${
              activeTab === tab
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab === 'primeraConsulta' ? 'Primera Consulta' : 'Reconsulta'}
          </button>
        ))}
      </div>

      {/* Tabla */}
      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="w-8 h-8 animate-spin text-brand-600" />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider sticky left-0 bg-slate-50 z-10">
                    Especialidad
                  </th>
                  {MONTHS.map(month => (
                    <th key={month} className="p-3 text-center text-xs font-bold text-slate-500 uppercase tracking-wider min-w-[70px]">
                      {month.substring(0, 3)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {/* FILA DE META (EDITABLE con botón Editar) */}
                <tr className="bg-brand-50 border-b-2 border-brand-200">
                  <td className="p-3 text-sm font-bold text-brand-800 whitespace-nowrap sticky left-0 bg-brand-50 z-10">
                    META {activeTab === 'primeraConsulta' ? 'PRIMERA CONSULTA' : 'RECONSULTA'}
                  </td>
                  {MONTHS.map((_, monthIdx) => (
                    <td key={monthIdx} className="p-2 text-center">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={currentTypeData.total[monthIdx] || 0}
                        onChange={e => updateGoalTotal(activeTab, monthIdx, e.target.value)}
                        disabled={!editingGoals}
                        className={`w-16 px-2 py-1.5 text-sm text-center border-2 rounded-lg font-bold ${
                          editingGoals
                            ? 'border-brand-400 bg-white text-brand-800 focus:outline-none focus:ring-2 focus:ring-brand-500'
                            : 'border-slate-200 bg-slate-50 text-slate-600 cursor-not-allowed'
                        }`}
                      />
                    </td>
                  ))}
                </tr>

                {/* Sección OBJETIVO */}
                <tr>
                  <td colSpan={13} className="p-2 bg-emerald-50 text-xs font-bold text-emerald-800 uppercase tracking-wider">
                    Objetivo — Datos reales del sistema
                  </td>
                </tr>
                {realTypeData.specialties.filter(s => s.category === 'objetivo').map(sp => (
                  <tr key={sp.specialty} className="border-b border-slate-100">
                    <td className="p-2 text-sm text-slate-700 whitespace-nowrap sticky left-0 bg-white z-10">
                      {sp.specialty}
                    </td>
                    {MONTHS.map((_, monthIdx) => (
                      <td key={monthIdx} className="p-2 text-center">
                        <span className={`text-sm font-semibold ${
                          (sp.monthlyCounts[monthIdx] || 0) > 0 ? 'text-slate-800' : 'text-slate-400'
                        }`}>
                          {sp.monthlyCounts[monthIdx] || 0}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}

                {/* Sección DERIVADA */}
                <tr>
                  <td colSpan={13} className="p-2 bg-blue-50 text-xs font-bold text-blue-800 uppercase tracking-wider">
                    Derivada — Datos reales del sistema
                  </td>
                </tr>
                {realTypeData.specialties.filter(s => s.category === 'derivada').map(sp => (
                  <tr key={sp.specialty} className="border-b border-slate-100">
                    <td className="p-2 text-sm text-slate-700 whitespace-nowrap sticky left-0 bg-white z-10">
                      {sp.specialty}
                    </td>
                    {MONTHS.map((_, monthIdx) => (
                      <td key={monthIdx} className="p-2 text-center">
                        <span className={`text-sm font-semibold ${
                          (sp.monthlyCounts[monthIdx] || 0) > 0 ? 'text-slate-800' : 'text-slate-400'
                        }`}>
                          {sp.monthlyCounts[monthIdx] || 0}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}

                {/* Total de especialidades (auto-calculado) */}
                <tr className="bg-slate-50 font-bold border-t-2 border-slate-200">
                  <td className="p-2 text-sm text-slate-700 whitespace-nowrap sticky left-0 bg-slate-50 z-10">
                    TOTAL ESPECIALIDADES
                  </td>
                  {MONTHS.map((_, monthIdx) => (
                    <td key={monthIdx} className="p-2 text-center">
                      <span className="text-sm font-bold text-slate-800">
                        {specialtyTotalsByMonth[monthIdx] || 0}
                      </span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Resumen */}
          <div className="p-4 bg-slate-50 border-t border-slate-200">
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <span className="text-slate-500">Meta total anual:</span>
                <span className="ml-2 font-bold text-brand-700">
                  {currentTypeData.total.reduce((a, b) => a + b, 0)}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Real total anual:</span>
                <span className="ml-2 font-bold text-slate-800">
                  {specialtyTotalsByMonth.reduce((a, b) => a + b, 0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-blue-50 rounded-xl border border-blue-200">
        <p className="text-sm text-blue-800">
          <strong>Nota:</strong> Los datos de cada especialidad se auto-completan analizando las consultas registradas en el sistema.
          Solo las filas <strong>META</strong> son editables (con el botón "Editar Metas").
        </p>
      </div>
    </div>
  );
};
