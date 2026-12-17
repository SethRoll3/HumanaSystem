import * as React from 'react';
import { useState, useEffect, useMemo } from 'react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, LabelList, Legend,
} from 'recharts';
import { TrendingUp, Loader2, Calendar, Filter, Target, AlertTriangle } from 'lucide-react';
import { Consultation } from '../../types';
import { monthlyTargetService } from '../../services/monthlyTargetService';
import { goalTone, REPORT_TONE_STYLES } from '../../utils/reportIndicatorTone';

interface MonthlyTargetChartProps {
  /** Consultas del periodo (para calcular el % alcanzado por mes) */
  consultations: Consultation[];
}

type MetricKey = 'prescription' | 'exams' | 'referrals';
type RangeMode = 'last6' | 'year';

const METRICS: { key: MetricKey; label: string; test: (c: Consultation) => boolean }[] = [
  {
    key: 'prescription',
    label: 'Receta FAR',
    test: c => !!(c.prescription && c.prescription.length > 0),
  },
  {
    key: 'exams',
    label: 'Exámenes Dx',
    test: c => !!(c.referralGroups && c.referralGroups.length > 0),
  },
  {
    key: 'referrals',
    label: 'Referencia Especialista',
    test: c => !!(c.specialtyReferrals && c.specialtyReferrals.length > 0),
  },
];

const getYM = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }).substring(0, 7);
const formatYM = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${months[m - 1]} ${String(y).slice(2)}`;
};

/**
 * Gráfico de evolución de la meta mensual (barras = alcanzado, línea = meta).
 * Permite cambiar rango (últimos 6 meses / año en curso / otro año) y métrica.
 */
export const MonthlyTargetChart: React.FC<MonthlyTargetChartProps> = ({ consultations }) => {
  const currentYear = new Date().getFullYear();
  const [rangeMode, setRangeMode] = useState<RangeMode>('last6');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [metricKey, setMetricKey] = useState<MetricKey>('prescription');
  const [targets, setTargets] = useState<Map<string, any>>(new Map());
  const [loadingTargets, setLoadingTargets] = useState(false);

  const metric = METRICS.find(m => m.key === metricKey)!;

  // Calcular los meses según el rango seleccionado
  const months = useMemo<string[]>(() => {
    const result: string[] = [];
    if (rangeMode === 'last6') {
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        result.push(getYM(d));
      }
    } else {
      for (let m = 1; m <= 12; m++) {
        result.push(`${selectedYear}-${String(m).padStart(2, '0')}`);
      }
    }
    return result;
  }, [rangeMode, selectedYear]);

  // Cargar metas para el rango seleccionado
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (months.length === 0) return;
      setLoadingTargets(true);
      try {
        const map = await monthlyTargetService.getRange(months[0], months[months.length - 1]);
        if (!cancelled) setTargets(map);
      } catch (e) {
        console.error('Error loading target range:', e);
      } finally {
        if (!cancelled) setLoadingTargets(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [months]);

  // Calcular datos del gráfico: % alcanzado por mes + meta
  const chartData = useMemo(() => {
    return months.map(ym => {
      const [y, m] = ym.split('-').map(Number);
      const monthConsultations = consultations.filter(c => {
        const d = new Date(c.date || 0);
        return d.getFullYear() === y && (d.getMonth() + 1) === m;
      });
      const total = monthConsultations.length;
      const achievedCount = monthConsultations.filter(metric.test).length;
      const achieved = total > 0 ? (achievedCount / total) * 100 : null;
      // La meta configurada es de recetas; exámenes y referencias son informativos.
      const target = metricKey === 'prescription' ? targets.get(ym)?.targetPercent ?? null : null;
      return {
        month: formatYM(ym),
        ym,
        achieved,
        target,
        total,
      };
    });
  }, [months, consultations, metric, metricKey, targets]);

  // Un dato sin meta no recibe una evaluación positiva o negativa.
  const barColor = (achieved: number | null, target: number | null) => {
    if (achieved === null) return REPORT_TONE_STYLES.neutral.fill;
    return REPORT_TONE_STYLES[goalTone(achieved, target)].fill;
  };

  const yearOptions = Array.from(new Set(
    consultations.map(c => new Date(c.date || 0).getFullYear())
  )).filter(y => !isNaN(y) && y > 2000).sort((a, b) => b - a);

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-5 border-b bg-gradient-to-r from-brand-50 to-emerald-50">
        <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-brand-600" /> Evolución de la Meta Mensual
        </h4>
        <p className="text-sm text-slate-500 mt-0.5">
          Porcentaje alcanzado por mes. La meta configurada se aplica solo a recetas; exámenes y referencias se muestran sin semáforo.
        </p>
      </div>

      {/* Controles: rango + métrica */}
      <div className="p-5 pb-0 flex flex-wrap items-center gap-3">
        {/* Selector de rango */}
        <div className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
            <button
              onClick={() => setRangeMode('last6')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${rangeMode === 'last6' ? 'bg-white text-brand-700 shadow' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Últimos 6 meses
            </button>
            <button
              onClick={() => { setRangeMode('year'); setSelectedYear(currentYear); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${rangeMode === 'year' && selectedYear === currentYear ? 'bg-white text-brand-700 shadow' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {currentYear} (12 meses)
            </button>
            <button
              onClick={() => setRangeMode('year')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${rangeMode === 'year' && selectedYear !== currentYear ? 'bg-white text-brand-700 shadow' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Otro año
            </button>
          </div>
        </div>

        {/* Selector de año (cuando modo "Otro año") */}
        {rangeMode === 'year' && (
          <select
            value={selectedYear}
            onChange={e => setSelectedYear(Number(e.target.value))}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-700 hover:border-brand-300 focus:border-brand-500 outline-none cursor-pointer"
          >
            {yearOptions.map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        )}

        {/* Selector de métrica */}
        <div className="flex items-center gap-2 ml-auto">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={metricKey}
            onChange={e => setMetricKey(e.target.value as MetricKey)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-700 hover:border-brand-300 focus:border-brand-500 outline-none cursor-pointer"
          >
            {METRICS.map(m => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Leyenda de colores */}
      <div className="px-5 pt-3 flex flex-wrap items-center gap-3 text-[10px] font-bold text-slate-500">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500" /> Alcanzó la meta</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500" /> Atención (80–99% de la meta)</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500" /> Crítico (&lt;80% de la meta)</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-400" /> Sin meta o sin datos</span>
      </div>

      {/* Gráfico */}
      <div className="p-5">
        {loadingTargets ? (
          <div className="flex items-center justify-center py-12 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin mr-2" />
            <p className="text-xs">Cargando metas del periodo...</p>
          </div>
        ) : chartData.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-12 text-center">No hay datos para el periodo seleccionado.</p>
        ) : (
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={chartData} margin={{ top: 30, right: 15, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fontWeight: 600 }} stroke="#94a3b8" />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} stroke="#94a3b8" unit="%" />
              <Tooltip
                formatter={(value: any, name: string) => {
                  if (value === null || value === undefined) return ['—', name];
                  return [`${Number(value).toFixed(1)}%`, name];
                }}
                labelFormatter={(label: string) => `Mes: ${label}`}
              />
              <Legend />
              <Bar dataKey="achieved" name="% Alcanzado" barSize={32} radius={[6, 6, 0, 0]}>
                {chartData.map((entry, idx) => (
                  <Cell key={idx} fill={barColor(entry.achieved, entry.target)} />
                ))}
                <LabelList
                  dataKey="achieved"
                  position="top"
                  formatter={(v: any) => (v === null ? '—' : `${Number(v).toFixed(0)}%`)}
                  style={{ fontSize: 10, fontWeight: 700, fill: '#1e293b' }}
                />
              </Bar>
              <Line
                dataKey="target"
                name="Meta"
                stroke="#475569"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={{ r: 4, fill: '#475569', strokeWidth: 2, stroke: '#fff' }}
                connectNulls={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}

        {/* Nota de meses sin meta configurada */}
        {chartData.some(d => d.target === null) && (
          <div className="mt-3 flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-lg p-3">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-[10px] text-amber-700">
              Algunos meses no tienen meta configurada. Configure cada mes en <strong>Panel Administrativo → Metas del Mes</strong> para completar la línea de meta.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
