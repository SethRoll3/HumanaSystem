import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Eye,
  FlaskConical,
  Loader2,
  Pill,
  Search,
  Stethoscope,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import { AmiguisSession, UserProfile } from '../../types';
import { amiguisSessionService } from '../../services/amiguisSessionService';

interface AmiguisHistoryListProps {
  currentUser: UserProfile;
  assistantId?: string;
  title?: string;
}

const formatDateTime = (value?: number) => value
  ? new Date(value).toLocaleString('es-GT', {
      timeZone: 'America/Guatemala',
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  : '—';

const formatMoney = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `Q${value.toFixed(2)}` : '—';

const decisionLabel = (taken: boolean | null) => {
  if (taken === true) return { label: 'Se lo llevó', classes: 'bg-emerald-100 text-emerald-700' };
  if (taken === false) return { label: 'No se lo llevó', classes: 'bg-red-100 text-red-700' };
  return { label: 'Sin marcar', classes: 'bg-slate-100 text-slate-500' };
};

export const AmiguisHistoryList: React.FC<AmiguisHistoryListProps> = ({
  currentUser,
  assistantId,
  title = 'Historial de Amiguis',
}) => {
  const [sessions, setSessions] = useState<AmiguisSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedSession, setSelectedSession] = useState<AmiguisSession | null>(null);
  const isAdmin = currentUser.role === 'admin';

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const data = assistantId
          ? await amiguisSessionService.listForAssistant(assistantId)
          : await amiguisSessionService.listAll();
        if (!cancelled) setSessions(data);
      } catch (error) {
        console.error('Error loading Amiguis sessions:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [assistantId]);

  const filteredSessions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59`).getTime() : null;

    return sessions.filter(session => {
      const dateMs = session.finalizedAt || session.startedAt;
      if (fromMs !== null && dateMs < fromMs) return false;
      if (toMs !== null && dateMs > toMs) return false;
      if (!term) return true;
      return [session.patientName, session.patientPreferredName, session.assistantName, session.doctorName]
        .filter(Boolean)
        .some(value => String(value).toLowerCase().includes(term));
    });
  }, [sessions, searchTerm, fromDate, toDate]);

  if (selectedSession) {
    return (
      <AmiguisSessionDetail
        session={selectedSession}
        isAdmin={isAdmin}
        onBack={() => setSelectedSession(null)}
      />
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b bg-slate-50/30 space-y-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-sm text-indigo-600">
                <ClipboardList className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">{title}</h3>
                <p className="text-xs text-slate-500">
                  {assistantId ? 'Sesiones finalizadas de acompañamiento' : 'Sesiones de acompañamiento de todos los asistentes'}
                </p>
              </div>
            </div>
            <div className="relative w-full md:max-w-xs">
              <Search className="absolute left-3 top-2.5 text-slate-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar paciente, doctor o asistente..."
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-indigo-200 transition-all shadow-sm"
                value={searchTerm}
                onChange={event => setSearchTerm(event.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-center gap-4 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">Filtros de fecha:</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-400 font-semibold px-1">Desde:</span>
                <input
                  type="date"
                  className="text-xs border-none p-0 focus:ring-0 text-slate-600"
                  value={fromDate}
                  onChange={event => setFromDate(event.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-400 font-semibold px-1">Hasta:</span>
                <input
                  type="date"
                  className="text-xs border-none p-0 focus:ring-0 text-slate-600"
                  value={toDate}
                  onChange={event => setToDate(event.target.value)}
                />
              </div>
              {(fromDate || toDate || searchTerm) && (
                <button
                  type="button"
                  onClick={() => { setFromDate(''); setToDate(''); setSearchTerm(''); }}
                  className="text-xs text-red-500 hover:text-red-700 font-bold bg-red-50 px-3 py-1.5 rounded-lg border border-red-100 transition-colors"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead className="bg-slate-200 text-[10px] text-slate-600 uppercase font-bold tracking-widest border-b border-slate-300">
              <tr>
                <th className="p-4">Fecha</th>
                <th className="p-4">Paciente</th>
                <th className="p-4">Doctor</th>
                {!assistantId && <th className="p-4">Asistente</th>}
                <th className="p-4">Estado</th>
                <th className="p-4 text-center">Medicamentos</th>
                <th className="p-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={assistantId ? 6 : 7} className="p-24 text-center text-slate-400">
                    <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest animate-pulse">
                      <Loader2 className="h-4 w-4 animate-spin" /> Cargando sesiones...
                    </span>
                  </td>
                </tr>
              ) : filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={assistantId ? 6 : 7} className="p-24 text-center text-slate-400 italic">
                    No se encontraron sesiones de Amiguis.
                  </td>
                </tr>
              ) : filteredSessions.map(session => {
                const required = (session.medications || []).filter(medication => medication.requiresDecision);
                const marked = required.filter(medication => medication.taken !== null).length;
                return (
                  <tr key={session.id} className="hover:bg-slate-50/80 transition-colors text-sm">
                    <td className="p-4 font-mono font-bold text-slate-500 text-xs">
                      {formatDateTime(session.finalizedAt || session.startedAt)}
                    </td>
                    <td className="p-4">
                      <p className="font-bold text-slate-800">{session.patientName}</p>
                      {session.patientPreferredName && (
                        <p className="text-xs text-slate-500">{session.patientPreferredName}</p>
                      )}
                    </td>
                    <td className="p-4 text-slate-600 text-xs">
                      {session.doctorName ? `Dr. ${session.doctorName}` : '—'}
                    </td>
                    {!assistantId && (
                      <td className="p-4 text-slate-600 text-xs">{session.assistantName || '—'}</td>
                    )}
                    <td className="p-4">
                      {session.status === 'finalized' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase border border-emerald-100">
                          <CheckCircle2 className="w-3 h-3" /> Finalizada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-[10px] font-bold uppercase border border-amber-100">
                          <AlertTriangle className="w-3 h-3" /> En curso
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-center text-xs font-bold text-slate-600">
                      {required.length > 0 ? `${marked}/${required.length} marcados` : 'Sin requeridos'}
                    </td>
                    <td className="p-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedSession(session)}
                        className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-all shadow-sm inline-flex items-center gap-2"
                      >
                        <Eye className="w-3 h-3" /> Ver detalle
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const AmiguisSessionDetail: React.FC<{
  session: AmiguisSession;
  isAdmin: boolean;
  onBack: () => void;
}> = ({ session, isAdmin, onBack }) => {
  const medications = session.medications || [];
  const labs = session.labs || [];
  const referrals = session.referrals || [];

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-sm font-bold hover:bg-slate-200 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al historial
      </button>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-indigo-50 px-6 py-4 border-b border-indigo-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-indigo-900">Sesión de Amiguis — {session.patientName}</h3>
            <p className="text-xs text-indigo-700 mt-1">
              {formatDateTime(session.finalizedAt || session.startedAt)}
              {' · '}
              {session.status === 'finalized' ? 'Finalizada' : 'En curso'}
            </p>
          </div>
          <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${session.status === 'finalized' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
            {session.status === 'finalized' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            {session.status === 'finalized' ? 'Finalizada' : 'En curso'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-5">
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-3">
              <User className="w-4 h-4 text-green-600" />
              <h4 className="text-sm font-bold text-slate-800">Paciente</h4>
            </div>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Nombre</dt><dd className="font-semibold text-slate-800">{session.patientName}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Nombre usual</dt><dd className="text-slate-700">{session.patientPreferredName || 'Sin registrar'}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Cuidador</dt><dd className="text-slate-700">{session.responsibleName || 'Sin registrar'}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Nombre usual del cuidador</dt><dd className="text-slate-700">{session.responsiblePreferredName || 'Sin registrar'}</dd></div>
              {session.responsiblePhone && <div><dt className="text-[10px] font-bold uppercase text-slate-400">Teléfono cuidador</dt><dd className="text-slate-700">{session.responsiblePhone}</dd></div>}
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Plan de fidelidad</dt><dd className="font-semibold text-slate-700">{session.loyaltyPlan === 'si' ? 'Sí — afiliado' : session.loyaltyPlan === 'no' ? 'No — no afiliado' : 'Sin definir'}</dd></div>
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Stethoscope className="w-4 h-4 text-blue-600" />
              <h4 className="text-sm font-bold text-slate-800">Consulta y sesión</h4>
            </div>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Doctor</dt><dd className="text-slate-700">{session.doctorName ? `Dr. ${session.doctorName}` : '—'}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Especialidad</dt><dd className="text-slate-700">{session.doctorSpecialty || '—'}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Fecha de consulta</dt><dd className="text-slate-700">{formatDateTime(session.consultationDate)}</dd></div>
              {session.diagnosis && <div><dt className="text-[10px] font-bold uppercase text-slate-400">Diagnóstico</dt><dd className="text-slate-700">{session.diagnosis}</dd></div>}
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Asistente</dt><dd className="text-slate-700">{session.assistantName || '—'}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Inicio</dt><dd className="text-slate-700">{formatDateTime(session.startedAt)}</dd></div>
              <div><dt className="text-[10px] font-bold uppercase text-slate-400">Finalización</dt><dd className="text-slate-700">{session.finalizedAt ? `${formatDateTime(session.finalizedAt)}${session.finalizedByName ? ` · ${session.finalizedByName}` : ''}` : 'Pendiente'}</dd></div>
            </dl>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <Pill className="w-4 h-4 text-emerald-600" />
          <h4 className="text-sm font-bold text-slate-800">Medicamentos y decisiones</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold">
              <tr>
                <th className="px-3 py-2 text-left">Medicamento</th>
                <th className="px-3 py-2 text-center">Cant.</th>
                <th className="px-3 py-2 text-left">Indicaciones</th>
                <th className="px-3 py-2 text-center">Disponibilidad</th>
                <th className="px-3 py-2 text-right">P. Unit.</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-center">Decisión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {medications.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-400 italic">Sin medicamentos registrados.</td></tr>
              ) : medications.map(medication => {
                const decision = decisionLabel(medication.taken);
                return (
                  <tr key={medication.key}>
                    <td className="px-3 py-2 font-semibold text-slate-800">{medication.name}</td>
                    <td className="px-3 py-2 text-center text-slate-600">{medication.quantity}</td>
                    <td className="px-3 py-2 text-slate-500 italic">{medication.dosage || '—'}</td>
                    <td className="px-3 py-2 text-center text-slate-600">
                      {medication.availability === 'external' ? 'Externo' :
                       medication.availability === 'out_of_stock' || medication.availability === 'not_found' ? 'Sin stock' :
                       medication.availability === 'low_stock' ? `Stock insuficiente (${medication.currentStock})` :
                       `Disponible (${medication.currentStock})`}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">{formatMoney(medication.price)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-700">{formatMoney(medication.totalPrice)}</td>
                    <td className="px-3 py-2 text-center">
                      {medication.requiresDecision ? (
                        <div className="flex flex-col items-center gap-1">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${decision.classes}`}>{decision.label}</span>
                          {medication.taken === false && medication.notTakenReason && (
                            <span className="text-[10px] text-slate-500">{medication.notTakenReason}</span>
                          )}
                        </div>
                      ) : <span className="text-[10px] text-slate-400">No aplica</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {medications.length > 0 && (
              <tfoot className="bg-slate-50 font-bold text-slate-700">
                <tr>
                  <td colSpan={5} className="px-3 py-2 text-right">Total medicamentos</td>
                  <td className="px-3 py-2 text-right">{formatMoney(session.totals?.medication || 0)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {(labs.length > 0 || referrals.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {labs.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-pink-50 flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-pink-600" />
                <h4 className="text-sm font-bold text-pink-800">Laboratorios</h4>
              </div>
              <div className="p-4 space-y-2">
                {labs.map((lab, index) => (
                  <div key={`${lab.name}-${index}`} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-700">{lab.name}</span>
                    <span className="font-semibold text-slate-700">{formatMoney(lab.price)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-800">
                  <span>Total laboratorios</span>
                  <span>{formatMoney(session.totals?.lab || 0)}</span>
                </div>
              </div>
            </div>
          )}

          {referrals.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-blue-50 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <h4 className="text-sm font-bold text-blue-800">Referencias</h4>
              </div>
              <div className="p-4 space-y-2">
                {referrals.map((referral, index) => (
                  <div key={`${referral.specialty}-${index}`} className="text-sm">
                    <p className="font-semibold text-slate-800">{referral.specialty}</p>
                    {referral.note && <p className="text-xs text-slate-500 italic">{referral.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {isAdmin && (
        <div className="text-[11px] text-slate-400 text-right">
          Sesión iniciada por {session.assistantName || '—'}
          {session.finalizedByName ? ` · finalizada por ${session.finalizedByName}` : ''}
        </div>
      )}
    </div>
  );
};
