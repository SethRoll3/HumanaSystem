import React from 'react';
import { CheckCircle, FileText, List, Lock, Zap, Search, Pill, LogIn, Clock } from 'lucide-react';
import { Appointment } from '../../types';
import { MedicalSpinner } from '../ui/MedicalSpinner';
import { hasCompleteNurseVitals, requiresNurseVitals } from '../../utils/nurseVitalsPolicy';

// Formatear tiempo transcurrido entre dos timestamps
const formatElapsed = (from: number, to: number): string => {
  const diff = Math.max(0, to - from);
  const totalMin = Math.floor(diff / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}min` : `${m} min`;
};

interface AgendaListViewPagination {
  currentPage: number;
  totalPages?: number;
  hasNext?: boolean;
  onPrev: () => void;
  onNext: () => void;
}

interface AgendaListViewProps {
  appointments: Appointment[];
  isDoctor: boolean;
  isResident: boolean;
  isNurse: boolean;
  isReceptionist: boolean;
  isAdmin: boolean;
  isAsistente?: boolean;
  isSaving: boolean;
  onOpenDetails: (appt: Appointment) => void;
  onOpenNurseIntake: (appt: Appointment) => void;
  onOpenResidentClinical: (appt: Appointment) => void;
  onOpenResidentMedications?: (appt: Appointment) => void;
  onStartConsultation: (appt: Appointment) => void;
  onViewSummary: (appt: Appointment) => void;
  onAttendPatient?: (appt: Appointment) => void;
  onMarkPatientEntered?: (appt: Appointment) => void;
  pagination?: AgendaListViewPagination;
  searchTerm?: string;
  onSearchTermChange?: (value: string) => void;
  dateFilter?: string;
  onDateFilterChange?: (value: string) => void;
  onClearDateFilter?: () => void;
  enableNurseResidentFlow?: boolean;
  isLoadingSearch?: boolean;
  isLoadingAgenda?: boolean;
}

export const AgendaListView: React.FC<AgendaListViewProps> = ({
  appointments,
  isDoctor,
  isResident,
  isNurse,
  isReceptionist,
  isAdmin,
  isAsistente = false,
  isSaving,
  onOpenDetails,
  onOpenNurseIntake,
  onOpenResidentClinical,
  onOpenResidentMedications,
  onStartConsultation,
  onViewSummary,
  onAttendPatient,
  onMarkPatientEntered,
  pagination,
  searchTerm,
  onSearchTermChange,
  dateFilter,
  onDateFilterChange,
  onClearDateFilter,
  enableNurseResidentFlow = true,
  isLoadingSearch = false,
  isLoadingAgenda = false
}) => {
  const showPagination = !!pagination;
  const showSearch = typeof searchTerm === 'string' && !!onSearchTermChange;
  const showDateFilter = typeof dateFilter === 'string' && !!onDateFilterChange;

  return (
    <div className="overflow-x-auto h-full flex flex-col">
      {showSearch && (
        <div className="p-4 border-b bg-slate-50/60">
          <div className="flex flex-col md:flex-row gap-3 md:items-center">
            <div className="relative w-full md:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => onSearchTermChange?.(e.target.value)}
                placeholder="Buscar paciente o médico..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-brand-400 outline-none"
              />
            </div>
            {showDateFilter && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={e => onDateFilterChange?.(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-brand-400 outline-none"
                />
                <button
                  type="button"
                  onClick={() => onClearDateFilter?.()}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Todos
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <table className="w-full text-left min-w-[700px]">
        <thead className="bg-slate-200 text-[10px] text-slate-600 uppercase font-bold tracking-widest border-b border-slate-300">
          <tr>
            <th className="p-4">Hora</th>
            <th className="p-4">Paciente</th>
            <th className="p-4">Observaciones</th>
            <th className="p-4">Médico</th>
            <th className="p-4">Estado</th>
            <th className="p-4 text-right">Acción</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {appointments
            .filter(appt => {
              if (!showSearch || !searchTerm) return true;
              const normalizeSearch = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
              const term = normalizeSearch(searchTerm);
              const p = normalizeSearch(appt.patientName || '');
              const d = normalizeSearch(appt.doctorName || '');
              return p.includes(term) || d.includes(term);
            })
            .map(appt => {
            const appointmentDate = appt.date instanceof Date ? appt.date : new Date(appt.date);
            const timeString = appointmentDate.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guatemala' });
            const isToday = appointmentDate.toDateString() === new Date().toDateString();
            const isImmediateTransfer = !!appt.immediateTransfer;
            const dateLabel = appointmentDate.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const isReadyForDoctor = appt.status === 'resident_intake';
            const isInProgress = appt.status === 'in_progress';
            // Flujo temporal sin enfermeria/residente: pago -> doctor.
            // Flujo original se conserva con enableNurseResidentFlow=true.
            const needsVitals = enableNurseResidentFlow && requiresNurseVitals(appt.reasonForConsultation);
            const canStartFromPaid = appt.status === 'paid_checked_in' && !needsVitals;
            const showDoctorButton = isDoctor && appt.status !== 'completed' && appt.status !== 'no_show';
            const isLocked = isDoctor && (!appt.checkedInAt || (enableNurseResidentFlow && appt.consultationType === 'Nueva' && !appt.residentClinicalCompleted) || (needsVitals && !hasCompleteNurseVitals(appt.nurseVitals?.values)) || (!isReadyForDoctor && !isInProgress && !canStartFromPaid));
            const canEditResidentFicha = enableNurseResidentFlow && isResident && appt.consultationType === 'Nueva' && !['in_progress', 'completed', 'cancelled', 'no_show'].includes(appt.status);
            const residentStatusLabel = isResident && appt.consultationType === 'Nueva' && appt.status === 'resident_intake';

            return (
              <tr key={appt.id} className={`${isImmediateTransfer ? 'bg-red-50/70 border-l-4 border-l-red-600' : appt.transferFreeConsultation ? 'bg-emerald-50/60 border-l-4 border-l-emerald-600' : isInProgress ? 'bg-amber-50/40' : 'hover:bg-slate-50/50 transition-colors'}`}>
                <td className="p-4 text-sm font-bold text-slate-500 font-mono">
                  <div>{timeString}</div>
                  <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-1">
                    {isToday ? 'Hoy' : dateLabel}
                  </div>
                </td>
                <td className="p-4 text-sm">
                  <div className="font-bold text-slate-800">{appt.patientName}</div>
                </td>
                <td className="p-4 text-sm text-slate-600 truncate max-w-[150px]">{appt.reason}</td>
                <td className="p-4 text-sm font-medium text-brand-700">
                  <div>Dr. {appt.doctorName}</div>
                  <div className="mt-1 text-xs font-medium text-slate-500">
                    Motivo de consulta: <span className="font-semibold text-slate-700">{appt.reasonForConsultation || 'Sin especificar'}</span>
                  </div>
                </td>
                <td className="p-4">
                  {isImmediateTransfer && (
                    <div className="mb-2 rounded-lg border border-red-300 bg-red-100 px-2.5 py-2 text-left text-xs font-extrabold text-red-800">
                      <span className="inline-flex items-center gap-1"><Zap className="h-3.5 w-3.5 fill-current" /> TRANSFERENCIA URGENTE</span>
                      <div className="mt-1 font-bold">Asignar: {appt.immediateTransferSpecialty || 'Especialidad pendiente'}</div>
                      {appt.immediateTransferDeadline && <div className="mt-0.5 font-medium">Antes de {new Date(appt.immediateTransferDeadline).toLocaleString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'short', timeStyle: 'short' })}</div>}
                    </div>
                  )}
                  {appt.transferFreeConsultation && (
                    <div className="mb-2 inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-xs font-extrabold text-emerald-800">
                      <CheckCircle className="h-3.5 w-3.5" /> TRANSFERENCIA AUTORIZADA · GRATIS
                    </div>
                  )}
                  {appt.status === 'scheduled' && <span className="px-3 py-1 bg-slate-100 text-slate-500 rounded-full text-xs font-bold border border-slate-200">Agendada</span>}
                  {appt.status === 'confirmed_phone' && <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-bold border border-yellow-200">Confirmada</span>}
                  {appt.status === 'paid_checked_in' && <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold border border-green-200 flex w-fit items-center gap-1"><CheckCircle className="w-3 h-3"/> En Sala</span>}
                  {appt.status === 'resident_intake' && (
                    <span className="px-3 py-1 bg-sky-100 text-sky-700 rounded-full text-xs font-bold border border-sky-200 flex w-fit items-center gap-1">
                      <CheckCircle className="w-3 h-3"/>{residentStatusLabel ? 'Ficha clínica completa' : 'Listo para consulta'}
                    </span>
                  )}
                  {appt.status === 'in_progress' && <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-bold border border-blue-200 animate-pulse">En Consulta</span>}
                  {appt.status === 'completed' && <span className="px-3 py-1 bg-gray-100 text-gray-500 rounded-full text-xs font-bold">Finalizada</span>}
                  {appt.status === 'no_show' && <span className="px-3 py-1 bg-red-50 text-red-600 rounded-full text-xs font-bold border border-red-200">No se presentó</span>}
                  {appt.isIGSS && (
                    <div className="mt-2">
                      <span className="inline-flex items-center gap-1 px-3 py-1 bg-fuchsia-100 text-fuchsia-700 rounded-full text-xs font-extrabold border border-fuchsia-300 uppercase tracking-[0.12em] shadow-sm">
                        IGSS
                      </span>
                    </div>
                  )}
                  {(appt as any).outOfSchedule && (
                    <div className="mt-2">
                      <span className="inline-flex items-center gap-1 px-3 py-1 bg-amber-100 text-amber-700 rounded-full text-xs font-extrabold border border-amber-300 uppercase tracking-[0.12em] shadow-sm">
                        ⏰ Fuera de horario
                      </span>
                    </div>
                  )}
                  {enableNurseResidentFlow && (isReceptionist || isAdmin) && (
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-[10px] text-slate-500 font-medium">
                        Signos vitales:
                      </span>
                      <span className="px-2 py-0.5 rounded-full border border-amber-200 bg-amber-50 text-[10px] font-bold text-amber-800">
                        {needsVitals ? 'Obligatorios · enfermería' : 'No aplican'}
                      </span>
                    </div>
                  )}
                </td>
                <td className="p-4">
                  <div className="flex flex-col items-end gap-2">
                    {/* Fila 1: Ver Detalle / Boleta */}
                    {(isReceptionist || isAdmin) && (
                      <button
                        onClick={() => onOpenDetails(appt)}
                        className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition shadow-sm flex items-center gap-1.5"
                      >
                        <FileText className="w-3 h-3" /> Ver Detalle / Boleta
                      </button>
                    )}

                    {/* Fila 2: Control de tiempo (Ingresó / Salió) */}
                    {(isReceptionist || isAdmin) && !appt.checkedInAt && ['paid_checked_in', 'resident_intake', 'in_progress'].includes(appt.status) && onMarkPatientEntered && (() => {
                      const apptTime = appt.date instanceof Date ? appt.date.getTime() : new Date(appt.date || 0).getTime();
                      const isWithinWindow = Date.now() >= apptTime - (60 * 60 * 1000);
                      if (!isWithinWindow) return null;
                      return (
                        <button
                          onClick={() => onMarkPatientEntered(appt)}
                          className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition shadow-sm flex items-center gap-1.5"
                        >
                          <LogIn className="w-3 h-3" /> Paciente Ingresó
                        </button>
                      );
                    })()}

                    {appt.checkedInAt && appt.checkedOutAt && (
                      <div className="px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-bold text-slate-600 flex items-center gap-1.5">
                        <Clock className="w-3 h-3" />
                        {formatElapsed(appt.checkedInAt, appt.checkedOutAt)}
                      </div>
                    )}

                    {/* Fila 3: Botones de enfermería/residente */}
                    {enableNurseResidentFlow && isNurse && appt.status === 'paid_checked_in' && (
                      <button
                        onClick={() => onOpenNurseIntake(appt)}
                        className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 transition shadow-sm flex items-center gap-1.5"
                      >
                        <FileText className="w-3 h-3" /> Evaluación Enfermería
                      </button>
                    )}

                    {enableNurseResidentFlow && isNurse && appt.status === 'completed' && (
                      <button
                        onClick={() => onViewSummary(appt)}
                        className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 transition shadow-sm flex items-center gap-1.5"
                      >
                        <List className="w-3 h-3" /> Ver Resumen
                      </button>
                    )}

                    {canEditResidentFicha && (
                      <button
                        onClick={() => onOpenResidentClinical(appt)}
                        className="px-3 py-1.5 bg-sky-600 text-white rounded-lg text-xs font-bold hover:bg-sky-700 transition shadow-sm flex items-center gap-1.5"
                      >
                        <FileText className="w-3 h-3" />
                        {appt.residentClinicalCompleted ? 'Editar ficha' : 'Llenar ficha'}
                      </button>
                    )}

                    {enableNurseResidentFlow && isResident && !['cancelled', 'no_show'].includes(appt.status) && onOpenResidentMedications && (
                      <button
                        type="button"
                        onClick={() => onOpenResidentMedications(appt)}
                        className="flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-50"
                      >
                        <Pill className="h-3 w-3" /> Medicamentos
                      </button>
                    )}

                    {/* Fila 4: Botón del doctor */}
                    {showDoctorButton && (
                      <button
                        onClick={() => onStartConsultation(appt)}
                        disabled={isLocked || isSaving}
                        className={`
                          px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm transition-all flex items-center gap-1.5
                          ${isLocked
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                            : 'bg-brand-600 text-white hover:bg-brand-700 shadow-md'
                          }
                        `}
                      >
                        {isLocked ? <Lock className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
                        {isInProgress ? 'Continuar' : 'Atender'}
                      </button>
                    )}

                    {/* Fila 5: Asistente */}
                    {isAsistente && appt.status === 'completed' && onAttendPatient && (
                      <button
                        onClick={() => onAttendPatient(appt)}
                        className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-xs font-bold hover:bg-green-700 transition shadow-sm flex items-center gap-1.5"
                      >
                        <Zap className="w-3 h-3" /> Atender
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
          {appointments.length === 0 && (
            <tr>
              <td colSpan={6} className="p-0">
                {isLoadingAgenda ? (
                  <MedicalSpinner message="Cargando citas..." />
                ) : isLoadingSearch ? (
                  <MedicalSpinner message="Buscando citas..." size="sm" />
                ) : (
                  <div className="p-12 text-center text-slate-400 italic font-medium">
                    {isResident ? 'No hay citas asignadas por ahora' :
                     isNurse ? 'No hay consultas activas o finalizadas por revisar' :
                     'No hay citas para mostrar'}
                  </div>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {showPagination && pagination && (
        <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-600">
          <button
            type="button"
            onClick={pagination.onPrev}
            disabled={pagination.currentPage === 1}
            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
          >
            Anterior
          </button>
          <span>
            Página {pagination.currentPage}{pagination.totalPages ? ` de ${pagination.totalPages}` : ''}
          </span>
          <button
            type="button"
            onClick={pagination.onNext}
            disabled={pagination.totalPages ? pagination.currentPage === pagination.totalPages : !pagination.hasNext}
            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
          >
            Siguiente
          </button>
        </div>
      )}
    </div>
  );
};
