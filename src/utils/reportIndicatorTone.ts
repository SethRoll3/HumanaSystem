export type ReportTone = 'good' | 'warning' | 'bad' | 'neutral';

export const rateTone = (rate: number | null | undefined, goodAt: number, warningAt: number): ReportTone => {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return 'neutral';
  if (rate >= goodAt) return 'good';
  if (rate >= warningAt) return 'warning';
  return 'bad';
};

export const goalTone = (actual: number, goal: number | null | undefined): ReportTone =>
  goal && goal > 0 ? rateTone(actual / goal * 100, 100, 80) : 'neutral';

export const REPORT_TONE_STYLES: Record<ReportTone, { bg: string; value: string; label: string; badge: string; dot: string; fill: string; text: string }> = {
  good: { bg: 'bg-emerald-50 border-emerald-200', value: 'text-emerald-800', label: 'text-emerald-800', badge: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500', fill: '#10b981', text: 'Bien' },
  warning: { bg: 'bg-amber-50 border-amber-200', value: 'text-amber-800', label: 'text-amber-800', badge: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500', fill: '#f59e0b', text: 'Atención' },
  bad: { bg: 'bg-red-50 border-red-200', value: 'text-red-800', label: 'text-red-800', badge: 'bg-red-100 text-red-800', dot: 'bg-red-500', fill: '#ef4444', text: 'Crítico' },
  neutral: { bg: 'bg-slate-50 border-slate-200', value: 'text-slate-800', label: 'text-slate-600', badge: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400', fill: '#94a3b8', text: 'Sin evaluación' },
};

export const reportToneClasses = (tone: ReportTone) => REPORT_TONE_STYLES[tone];
