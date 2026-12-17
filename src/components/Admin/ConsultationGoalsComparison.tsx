import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Target } from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { AnnualConsultationGoals, Consultation } from '../../types';
import { MONTHS } from '../../services/consultationGoalsService';
import { analyzeConsultationCounts } from '../../utils/consultationAnalytics';

interface ConsultationGoalsComparisonProps {
  consultationGoals: AnnualConsultationGoals | null;
  reportYear: number;
  startDate: string;
}

type GoalType = 'primeraConsulta' | 'reconsulta';

const TABS: Array<{ key: GoalType; label: string }> = [
  { key: 'primeraConsulta', label: 'Primera Consulta' },
  { key: 'reconsulta', label: 'Reconsulta' },
];

export const ConsultationGoalsComparison: React.FC<ConsultationGoalsComparisonProps> = ({
  consultationGoals,
  reportYear,
  startDate,
}) => {
  const [activeTab, setActiveTab] = useState<GoalType>('primeraConsulta');
  const [yearConsultations, setYearConsultations] = useState<Consultation[]>([]);
  const [loadingRealData, setLoadingRealData] = useState(true);

  // Igual que "Metas del Mes": cargar todas las consultas del año seleccionado.
  useEffect(() => {
    let cancelled = false;
    setLoadingRealData(true);
    const startOfYear = new Date(reportYear, 0, 1).getTime();
    const endOfYear = new Date(reportYear, 11, 31, 23, 59, 59, 999).getTime();
    const yearQuery = query(
      collection(db, 'consultations'),
      where('date', '>=', startOfYear),
      where('date', '<=', endOfYear),
    );

    getDocs(yearQuery)
      .then(snapshot => {
        if (cancelled) return;
        setYearConsultations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Consultation));
      })
      .catch(() => {
        if (!cancelled) setYearConsultations([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRealData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reportYear]);

  const realCounts = useMemo(
    () => analyzeConsultationCounts(yearConsultations, reportYear),
    [yearConsultations, reportYear]
  );

  const startMonth = useMemo(() => {
    const [, month] = startDate.split('-').map(Number);
    return (month || 1) - 1;
  }, [startDate]);

  if (!consultationGoals) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center gap-2 text-slate-500">
          <Target className="w-5 h-5" />
          <p className="text-sm">No hay metas de consulta configuradas para {reportYear}. Configurelas en Panel Administrativo → Metas de Consulta.</p>
        </div>
      </div>
    );
  }

  const activeLabel = TABS.find(tab => tab.key === activeTab)?.label || '';

  const renderTable = (typeKey: GoalType) => {
    const goals = consultationGoals[typeKey];
    const real = realCounts[typeKey];
    const objetivoSpecialties = goals.specialties.filter(item => item.category === 'objetivo');
    const derivadaSpecialties = goals.specialties.filter(item => item.category === 'derivada');

    const renderRow = (goalSpecialty: { specialty: string; values: number[] }, realSpecialty?: { monthlyCounts: number[] }) => {
      const realMonthly = realSpecialty?.monthlyCounts || new Array(12).fill(0);
      const goalTotal = goalSpecialty.values.reduce((sum, value) => sum + value, 0);
      const realTotal = realMonthly.reduce((sum, value) => sum + value, 0);
      const diff = realTotal - goalTotal;

      return (
        <tr key={goalSpecialty.specialty} className="border-b border-slate-100 hover:bg-slate-50">
          <td className="p-2 text-sm text-slate-700 whitespace-nowrap sticky left-0 bg-white z-10">
            {goalSpecialty.specialty}
          </td>
          {MONTHS.map((_, monthIdx) => {
            const meta = goalSpecialty.values[monthIdx] || 0;
            const realValue = realMonthly[monthIdx] || 0;
            const monthDiff = realValue - meta;
            const isSelectedMonth = monthIdx === startMonth;

            return (
              <td key={monthIdx} className={`p-1 text-center ${isSelectedMonth ? 'bg-brand-50' : ''}`}>
                <div className="flex flex-col items-center gap-0.5">
                  <span className={`text-xs font-bold ${monthDiff >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {realValue}
                  </span>
                  <span className="text-[10px] text-slate-400">/ {meta}</span>
                  {meta > 0 && (
                    <span className={`text-[9px] font-bold px-1 rounded ${
                      realValue >= meta ? 'bg-emerald-100 text-emerald-700' :
                      realValue >= meta * 0.8 ? 'bg-amber-100 text-amber-700' :
                      'bg-red-100 text-red-700'
                    }`}>
                      {((realValue / meta) * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              </td>
            );
          })}
          <td className={`p-2 text-center text-sm font-bold ${diff >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
            {diff > 0 ? '+' : ''}{diff}
          </td>
        </tr>
      );
    };

    return (
      <>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr className="text-left text-slate-500 text-xs uppercase tracking-wider">
                <th className="p-2 font-bold sticky left-0 bg-slate-50 z-10">Especialidad</th>
                {MONTHS.map(month => (
                  <th key={month} className={`p-2 font-bold text-center min-w-[60px] ${MONTHS.indexOf(month) === startMonth ? 'bg-brand-100 text-brand-800' : ''}`}>
                    {month.substring(0, 3)}
                  </th>
                ))}
                <th className="p-2 font-bold text-center">Dif.</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={14} className="p-2 bg-emerald-50 text-xs font-bold text-emerald-800 uppercase">
                  Objetivo
                </td>
              </tr>
              {objetivoSpecialties.map(specialty => (
                renderRow(
                  specialty,
                  real.specialties.find(item => item.specialty === specialty.specialty)
                )
              ))}

              <tr>
                <td colSpan={14} className="p-2 bg-blue-50 text-xs font-bold text-blue-800 uppercase">
                  Derivada
                </td>
              </tr>
              {derivadaSpecialties.map(specialty => (
                renderRow(
                  specialty,
                  real.specialties.find(item => item.specialty === specialty.specialty)
                )
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-200">
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-slate-500">Total real anual:</span>
              <span className="ml-2 font-bold text-slate-800">
                {real.total.reduce((sum, value) => sum + value, 0)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Total meta anual:</span>
              <span className="ml-2 font-bold text-slate-800">
                {goals.total.reduce((sum, value) => sum + value, 0)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Diferencia:</span>
              <span className={`ml-2 font-bold ${
                real.total.reduce((sum, value) => sum + value, 0) >= goals.total.reduce((sum, value) => sum + value, 0)
                  ? 'text-emerald-700' : 'text-red-600'
              }`}>
                {real.total.reduce((sum, value) => sum + value, 0) - goals.total.reduce((sum, value) => sum + value, 0) > 0 ? '+' : ''}
                {real.total.reduce((sum, value) => sum + value, 0) - goals.total.reduce((sum, value) => sum + value, 0)}
              </span>
            </div>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <Target className="w-5 h-5 text-brand-600" />
          Metas de Consulta — Comparación Anual {reportYear}
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          Los datos reales se calculan con todas las consultas del año, igual que en Metas del Mes. Se muestra: <strong>Real</strong> / <strong>Meta</strong> con % de cumplimiento.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div role="tablist" aria-label="Tipo de consulta" className="flex gap-1 border-b border-slate-200 px-4">
          {TABS.map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`border-b-2 px-4 py-3 text-sm font-bold transition-colors ${
                activeTab === tab.key
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-4 bg-slate-50 border-b border-slate-200">
          <h4 className="text-lg font-bold text-slate-800">{activeLabel}</h4>
          <p className="text-sm text-slate-500">
            Real (arriba) / Meta (abajo) · {reportYear} · Mes seleccionado resaltado
          </p>
        </div>

        {loadingRealData ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm font-semibold text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            Cargando datos reales del año…
          </div>
        ) : (
          renderTable(activeTab)
        )}
      </div>
    </div>
  );
};
