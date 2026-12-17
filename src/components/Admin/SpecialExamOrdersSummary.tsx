import * as React from 'react';
import { useMemo, useState } from 'react';
import { Brain, Download, ScanLine } from 'lucide-react';
import { toast } from 'sonner';
import { SpecialExamCategory, SpecialExamOrderRow } from '../../utils/specialExamOrderReport';

interface Props {
  rows: SpecialExamOrderRow[];
  periodLabel: string;
  loading: boolean;
  error: boolean;
  onExport: (rows: SpecialExamOrderRow[]) => Promise<void>;
}

const categoryLabels: Record<SpecialExamCategory, string> = {
  resonance: 'Resonancia', 'super-eeg': 'Super EEG', eeg: 'Otros EEG'
};

const statusLabels: Record<SpecialExamOrderRow['status'], string> = {
  in_progress: 'En curso', finished: 'Finalizada', delivered: 'Entregada'
};

export const SpecialExamOrdersSummary: React.FC<Props> = ({ rows, periodLabel, loading, error, onExport }) => {
  const [category, setCategory] = useState<'all' | SpecialExamCategory>('all');
  const [doctor, setDoctor] = useState('all');
  const [exporting, setExporting] = useState(false);

  const doctorOptions = useMemo(() => [...new Map(rows.map(row => [row.doctorId || row.doctorName, row.doctorName])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'es')), [rows]);
  const filteredRows = useMemo(() => rows.filter(row =>
    (category === 'all' || row.category === category) && (doctor === 'all' || (row.doctorId || row.doctorName) === doctor)
  ), [rows, category, doctor]);

  const exportRows = async () => {
    setExporting(true);
    try { await onExport(filteredRows); }
    catch (error) { console.error('No se pudo exportar el informe de órdenes especiales', error); toast.error('No se pudo exportar el informe.'); }
    finally { setExporting(false); }
  };

  const counts = {
    resonance: rows.filter(row => row.category === 'resonance').length,
    superEeg: rows.filter(row => row.category === 'super-eeg').length,
    eeg: rows.filter(row => row.category === 'eeg').length,
  };

  return <section aria-label="Informe de resonancias y EEG indicados" className="overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 p-5">
      <div>
        <h3 className="flex items-center gap-2 text-xl font-bold text-slate-900"><ScanLine className="h-6 w-6 text-indigo-700" /> Resonancias y EEG indicados</h3>
        <p className="mt-1 text-sm text-slate-600">Órdenes guardadas del {periodLabel}. Cada estudio aparece por separado con el médico que lo solicitó.</p>
        <p className="mt-1 text-xs text-slate-500">Son indicaciones médicas; este informe no confirma que el estudio se haya realizado o vendido.</p>
      </div>
      <button type="button" onClick={exportRows} disabled={loading || error || exporting || filteredRows.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
        <Download className="h-4 w-4" /> {exporting ? 'Exportando…' : 'Exportar Excel'}
      </button>
    </div>

    <p className="px-5 pt-4 text-xs font-semibold text-slate-500">Totales de todos los médicos en el período seleccionado</p>
    <div className="grid gap-3 p-5 pt-2 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="text-sm font-bold text-slate-600">Total de estudios</p><p className="mt-1 text-3xl font-bold text-slate-900">{loading ? '…' : error ? '—' : rows.length}</p></div>
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4"><p className="text-sm font-bold text-indigo-800">Resonancias</p><p className="mt-1 text-3xl font-bold text-indigo-900">{loading ? '…' : error ? '—' : counts.resonance}</p></div>
      <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4"><p className="flex items-center gap-1 text-sm font-bold text-violet-800"><Brain className="h-4 w-4" /> Super EEG</p><p className="mt-1 text-3xl font-bold text-violet-900">{loading ? '…' : error ? '—' : counts.superEeg}</p></div>
      <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4"><p className="text-sm font-bold text-teal-800">Otros EEG</p><p className="mt-1 text-3xl font-bold text-teal-900">{loading ? '…' : error ? '—' : counts.eeg}</p></div>
    </div>

    <div className="flex flex-wrap items-end gap-3 border-y border-slate-100 bg-slate-50/70 px-5 py-4">
      <label className="text-sm font-semibold text-slate-700">Tipo de estudio
        <select aria-label="Filtrar informe por tipo de estudio" value={category} onChange={event => setCategory(event.target.value as typeof category)} className="mt-1 block min-w-48 rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="all">Todos los tipos</option><option value="resonance">Resonancia</option><option value="super-eeg">Super EEG</option><option value="eeg">Otros EEG</option>
        </select>
      </label>
      <label className="text-sm font-semibold text-slate-700">Médico que indicó
        <select aria-label="Filtrar informe por médico" value={doctor} onChange={event => setDoctor(event.target.value)} className="mt-1 block min-w-52 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="all">Todos los médicos</option>{doctorOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <p className="pb-2 text-sm text-slate-600">Mostrando <strong>{filteredRows.length}</strong> de {rows.length} órdenes. Los filtros también se aplican al Excel.</p>
    </div>

    {loading ? <p role="status" className="p-6 text-sm text-slate-600">Cargando órdenes del período…</p>
      : error ? <p role="alert" className="p-6 text-sm font-semibold text-red-700">No se pudieron consultar las órdenes de este período. Use el botón de actualizar para reintentar.</p>
      : filteredRows.length === 0 ? <p className="p-6 text-sm text-slate-600">No hay órdenes de este tipo y médico en el período seleccionado.</p>
      : <div className="max-h-[440px] overflow-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="sticky top-0 bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-600"><tr><th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Estudio</th><th className="px-4 py-3">Paciente</th><th className="px-4 py-3">Médico que indicó</th><th className="px-4 py-3">Consulta</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{filteredRows.map(row => <tr key={row.key} className="hover:bg-slate-50">
            <td className="whitespace-nowrap px-4 py-3 text-slate-700">{new Date(row.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })}</td>
            <td className="px-4 py-3"><span className="font-semibold text-slate-900">{row.examName}</span><span className="block text-xs text-slate-500">{categoryLabels[row.category]}</span></td>
            <td className="px-4 py-3 text-slate-700">{row.patientName}</td>
            <td className="px-4 py-3 font-medium text-slate-800">{row.doctorName}</td>
            <td className="px-4 py-3 text-slate-600">{statusLabels[row.status]}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
};
