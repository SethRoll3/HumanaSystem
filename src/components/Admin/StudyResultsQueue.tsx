import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { toast } from 'sonner';
import { Clock, Filter, FlaskConical, Search, Stethoscope, X } from 'lucide-react';
import { db } from '../../firebase/config';
import { Consultation, Patient, UserProfile } from '../../types';
import { gtDateToMs } from '../../utils/gtTimezone';
import {
  getLegacyStudyFiles,
  getStudyResultForOrder,
  getStudyStatus,
  isStudyReviewed,
  StudyStatus,
  StudyType,
  studyTypeLabel,
} from '../../utils/studyResults';
import { LabResultsManager } from '../Patients/LabResultsManager';

interface Props {
  user: UserProfile;
}

type QueueType = 'laboratorio' | StudyType;

interface QueueRow {
  id: string;
  type: QueueType;
  examName: string;
  examDate?: number;
  status: StudyStatus;
  reviewed: boolean;
  isLegacy: boolean;
}

interface QueueGroup {
  consultation: Consultation;
  rows: QueueRow[];
}

const todayGt = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });

const formatDate = (value?: number) => value
  ? new Date(value).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: 'short', year: 'numeric' })
  : 'Sin fecha';

const statusClasses = (status: StudyStatus) => status === 'completo'
  ? 'bg-emerald-100 text-emerald-800'
  : status === 'parcial'
    ? 'bg-amber-100 text-amber-800'
    : 'bg-slate-100 text-slate-600';

const typeClasses = (type: QueueType) => type === 'eeg'
  ? 'bg-violet-100 text-violet-800'
  : type === 'resonancia'
    ? 'bg-sky-100 text-sky-800'
    : 'bg-emerald-100 text-emerald-800';

const typeIcon = (type: QueueType) => type === 'eeg'
  ? <Stethoscope className="h-4 w-4" />
  : type === 'resonancia'
    ? <Clock className="h-4 w-4" />
    : <FlaskConical className="h-4 w-4" />;

const labNames = (consultation: Consultation): string[] => {
  const names = [
    ...(consultation.exams || []),
    ...(consultation.referralGroups || []).flatMap(group => group.exams || []),
  ];
  return [...new Set(names.map(name => name.trim()).filter(Boolean))];
};

const buildRows = (consultation: Consultation): QueueRow[] => {
  const rows: QueueRow[] = [];

  labNames(consultation).forEach(name => {
    const results = (consultation.labResults || []).filter(result => result.examName?.trim() === name);
    const latest = results.slice().sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0))[0];
    rows.push({
      id: `lab-${name}`,
      type: 'laboratorio',
      examName: name,
      examDate: latest?.examDate,
      status: results.length ? 'completo' : 'pendiente',
      reviewed: false,
      isLegacy: results.some(result => !result.examDate),
    });
  });

  const orders = [
    ...(consultation.resonanceOrders || []).map((order, index) => ({ type: 'resonancia' as const, order, index })),
    ...(consultation.eegOrders || []).map((order, index) => ({ type: 'eeg' as const, order, index })),
  ];
  orders.forEach(({ type, order, index }) => {
    const result = getStudyResultForOrder(consultation, type, order, index);
    const legacy = getLegacyStudyFiles(consultation, type, order.examName);
    const status = getStudyStatus(result, type);
    rows.push({
      id: `${type}-${index}-${order.examName || ''}`,
      type,
      examName: order.examName || studyTypeLabel(type),
      examDate: result?.examDate,
      status: status === 'pendiente' && legacy.length > 0 ? 'completo' : status,
      reviewed: !!result && isStudyReviewed(consultation, result.id),
      isLegacy: !result && legacy.length > 0,
    });
  });

  return rows;
};

export const StudyResultsQueue: React.FC<Props> = ({ user }) => {
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [loading, setLoading] = useState(true);
  const [patientFilter, setPatientFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QueueType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StudyStatus>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [uploadTarget, setUploadTarget] = useState<{ patient: Patient; consultationId: string } | null>(null);
  const [loadingPatient, setLoadingPatient] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const snapshot = await getDocs(query(collection(db, 'consultations'), orderBy('date', 'desc'), limit(500)));
      const available = snapshot.docs
        .map(item => ({ id: item.id, ...item.data() } as Consultation))
        .filter(item => ['finished', 'delivered'].includes(item.status) && buildRows(item).length > 0);
      setConsultations(available);
    } catch (error) {
      console.error(error);
      toast.error('No se pudieron cargar los estudios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const patientOptions = useMemo(() => {
    const map = new Map<string, string>();
    consultations.forEach(item => {
      if (item.patientId) map.set(item.patientId, item.patientName || 'Paciente sin nombre');
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [consultations]);

  const groups = useMemo<QueueGroup[]>(() => {
    const startMs = startDate ? gtDateToMs(startDate) : null;
    const endMs = endDate ? gtDateToMs(endDate, true) : null;
    return consultations
      .filter(item => patientFilter === 'all' || item.patientId === patientFilter)
      .filter(item => !startMs || item.date >= startMs)
      .filter(item => !endMs || item.date <= endMs)
      .map(item => ({
        consultation: item,
        rows: buildRows(item).filter(row => typeFilter === 'all' || row.type === typeFilter)
          .filter(row => statusFilter === 'all' || row.status === statusFilter),
      }))
      .filter(item => item.rows.length > 0)
      .sort((a, b) => b.consultation.date - a.consultation.date);
  }, [consultations, patientFilter, typeFilter, statusFilter, startDate, endDate]);

  const allRows = consultations.flatMap(buildRows);
  const counts = {
    pending: allRows.filter(row => row.status === 'pendiente').length,
    partial: allRows.filter(row => row.status === 'parcial').length,
    complete: allRows.filter(row => row.status === 'completo').length,
  };

  const openUpload = async (consultation: Consultation) => {
    if (!consultation.patientId) return;
    setLoadingPatient(true);
    try {
      const snapshot = await getDoc(doc(db, 'patients', consultation.patientId));
      if (!snapshot.exists()) {
        toast.error('No se encontró el paciente.');
        return;
      }
      setUploadTarget({ patient: { id: snapshot.id, ...snapshot.data() } as Patient, consultationId: consultation.id! });
    } catch (error) {
      console.error(error);
      toast.error('No se pudo abrir la carga de resultados.');
    } finally {
      setLoadingPatient(false);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2"><FlaskConical className="h-6 w-6 text-brand-600" /> Estudios y resultados</h2>
          <p className="text-base text-slate-500 mt-1">Órdenes de laboratorio, resonancia y EEG agrupadas por cita. Cargue la fecha del examen, el archivo y la lectura del EEG.</p>
        </div>
        <button type="button" onClick={load} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">Actualizar</button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['Pendientes', counts.pending, 'text-rose-700 bg-rose-50 border-rose-200'],
          ['Lectura pendiente', counts.partial, 'text-amber-700 bg-amber-50 border-amber-200'],
          ['Completos', counts.complete, 'text-emerald-700 bg-emerald-50 border-emerald-200'],
        ].map(([label, value, classes]) => (
          <div key={String(label)} className={`rounded-2xl border p-4 ${classes}`}>
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-xs font-bold uppercase tracking-wide">{label}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-700"><Filter className="h-4 w-4" /> Filtros</div>
        <div className="grid gap-3 md:grid-cols-5">
          <label className="text-xs font-semibold text-slate-600">Paciente
            <select value={patientFilter} onChange={event => setPatientFilter(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm">
              <option value="all">Todos los pacientes</option>
              {patientOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Tipo
            <select value={typeFilter} onChange={event => setTypeFilter(event.target.value as typeof typeFilter)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm">
              <option value="all">Todos</option>
              <option value="laboratorio">Laboratorio</option>
              <option value="resonancia">Resonancia</option>
              <option value="eeg">EEG</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Estado
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value as typeof statusFilter)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm">
              <option value="all">Todos</option>
              <option value="pendiente">Pendiente</option>
              <option value="parcial">Lectura pendiente</option>
              <option value="completo">Completo</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Desde
            <input type="date" value={startDate} max={todayGt()} onChange={event => setStartDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">Hasta
            <input type="date" value={endDate} max={todayGt()} onChange={event => setEndDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Cargando estudios…</div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Search className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="font-bold text-slate-700">No hay estudios con esos filtros.</p>
          <p className="text-sm text-slate-500">Cambie el paciente, el tipo, el estado o el rango de fechas.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map(group => (
            <section key={group.consultation.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <p className="font-bold text-slate-800">
                    {new Date(group.consultation.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'full' })}
                    <span className="ml-2 text-sm font-normal text-slate-500">
                      {new Date(group.consultation.date).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </p>
                  <p className="text-sm text-slate-500">{group.consultation.patientName} · Dr. {group.consultation.doctorName?.replace('Dr. ', '') || 'Sin nombre'}</p>
                </div>
                <button type="button" onClick={() => openUpload(group.consultation)} disabled={loadingPatient} className="rounded-lg bg-brand-700 px-3 py-2 text-xs font-bold text-white hover:bg-brand-800 disabled:opacity-50">
                  Subir resultado
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {group.rows.map(row => (
                  <div key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold uppercase ${typeClasses(row.type)}`}>
                      {typeIcon(row.type)} {row.type === 'laboratorio' ? 'Laboratorio' : studyTypeLabel(row.type)}
                    </span>
                    <p className="min-w-0 flex-1 font-semibold text-slate-800">{row.examName}</p>
                    <p className="text-xs text-slate-500">{formatDate(row.examDate)}</p>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClasses(row.status)}`}>
                      {row.status === 'completo' ? (row.isLegacy ? 'Cargado (legado)' : 'Completo') : row.status === 'parcial' ? 'Lectura pendiente' : 'Pendiente'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {uploadTarget && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-label="Cargar resultados de estudios">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 bg-slate-900 px-5 py-4 text-white">
              <div>
                <h3 className="text-lg font-bold">Cargar resultados</h3>
                <p className="text-sm text-slate-200">{uploadTarget.patient.fullName}</p>
              </div>
              <button type="button" onClick={() => setUploadTarget(null)} aria-label="Cerrar carga de resultados" className="rounded-lg p-2 hover:bg-slate-700"><X className="h-5 w-5" /></button>
            </div>
            <div className="overflow-y-auto p-4">
              <LabResultsManager
                patient={uploadTarget.patient}
                currentUser={user}
                initialConsultationId={uploadTarget.consultationId}
                onUpdated={load}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
