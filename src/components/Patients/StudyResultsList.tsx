import { CheckCircle2, Clock, FileText, Image as ImageIcon, Stethoscope } from 'lucide-react';
import { Consultation, StudyFile } from '../../types';
import {
  getLegacyStudyFiles,
  getStudyOrders,
  getStudyResultForOrder,
  getStudyReviewKey,
  getStudyStatus,
  isStudyReviewed,
  studyStatusLabel,
  studyTypeLabel,
  StudyStatus,
  StudyType,
} from '../../utils/studyResults';

interface Props {
  consultations: Consultation[];
  showPatient?: boolean;
  canReview?: boolean;
  onMarkReviewed?: (consultation: Consultation, resultId: string) => void;
  reviewingKey?: string | null;
  emptyMessage?: string;
}

const formatDate = (value?: number) => value
  ? new Date(value).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: 'short', year: 'numeric' })
  : 'Fecha no registrada';

const statusClasses = (status: StudyStatus) => status === 'completo'
  ? 'bg-emerald-100 text-emerald-800'
  : status === 'parcial'
    ? 'bg-amber-100 text-amber-800'
    : 'bg-slate-100 text-slate-600';

const fileIcon = (mimeType?: string) => mimeType?.startsWith('image/')
  ? <ImageIcon className="h-4 w-4" />
  : <FileText className="h-4 w-4" />;

const StudyFileLink = ({ file }: { file: StudyFile }) => (
  <a href={file.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-sky-800 underline break-all">
    {fileIcon(file.mimeType)}
    {file.name}
  </a>
);

export const StudyResultsList = ({
  consultations,
  showPatient = false,
  canReview = false,
  onMarkReviewed,
  reviewingKey,
  emptyMessage = 'No hay estudios de resonancia o EEG registrados.',
}: Props) => {
  const withStudies = consultations
    .map(consultation => ({ consultation, orders: getStudyOrders(consultation) }))
    .filter(item => item.orders.length > 0 || (item.consultation.studyResults || []).length > 0)
    .sort((a, b) => b.consultation.date - a.consultation.date);

  if (withStudies.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">{emptyMessage}</p>;
  }

  return (
    <div className="space-y-5">
      {withStudies.map(({ consultation, orders }) => (
        <div key={consultation.id || String(consultation.date)} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div>
              <p className="text-sm font-bold text-slate-800">
                {new Date(consultation.date).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', dateStyle: 'medium' })}
                {showPatient && consultation.patientName ? ` · ${consultation.patientName}` : ''}
              </p>
              <p className="text-xs text-slate-500">Dr. {consultation.doctorName?.replace('Dr. ', '') || 'Sin nombre'}</p>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {orders.length} estudio{orders.length === 1 ? '' : 's'}
            </span>
          </div>

          {orders.map(({ type, order, index }) => {
            const result = getStudyResultForOrder(consultation, type, order, index);
            const legacyFiles = getLegacyStudyFiles(consultation, type, order.examName);
            const status = getStudyStatus(result, type);
            const reviewed = result ? isStudyReviewed(consultation, result.id) : false;
            const displayStatus = status === 'pendiente' && legacyFiles.length > 0 ? 'completo' : status;
            return (
              <div key={`${type}-${index}-${order.examName || ''}`} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${type === 'eeg' ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800'}`}>
                        {studyTypeLabel(type as StudyType)}
                      </span>
                      <p className="font-bold text-slate-800">{order.examName || studyTypeLabel(type as StudyType)}</p>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {order.probableDiagnosis ? `Diagnóstico probable: ${order.probableDiagnosis}` : 'Sin diagnóstico probable'}
                      {type === 'eeg' && (order as any).duration ? ` · ${(order as any).duration}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClasses(displayStatus)}`}>
                      {displayStatus === 'completo' && legacyFiles.length > 0 && !result ? 'Cargado (legado)' : studyStatusLabel(displayStatus)}
                    </span>
                    {reviewed && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700"><CheckCircle2 className="h-3 w-3" /> Revisado</span>}
                  </div>
                </div>

                {result?.examDate && <p className="text-xs font-semibold text-slate-600">Fecha del examen: {formatDate(result.examDate)}</p>}

                {(result?.examFiles?.length || legacyFiles.length) > 0 ? (
                  <div className="space-y-1 rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Examen</p>
                    {result?.examFiles?.map(file => <StudyFileLink key={`${file.url}-${file.uploadedAt}`} file={file} />)}
                    {legacyFiles.map((file, fileIndex) => (
                      <a key={`${file.url}-${fileIndex}`} href={file.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-sky-800 underline break-all">
                        {fileIcon(file.type)}
                        {file.name}
                        <span className="text-[10px] text-slate-400 no-underline">(legado)</span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700"><Clock className="h-3.5 w-3.5" /> Pendiente de cargar el examen.</p>
                )}

                {type === 'eeg' && (result?.readingText?.trim() || result?.readingFiles?.length) && (
                  <div className="space-y-1 rounded-lg bg-violet-50 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-violet-700">Lectura del EEG</p>
                    {result?.readingText && <p className="whitespace-pre-line text-sm text-slate-800">{result.readingText}</p>}
                    {result?.readingFiles?.map(file => <StudyFileLink key={`${file.url}-${file.uploadedAt}`} file={file} />)}
                  </div>
                )}

                {type === 'eeg' && result && !result.readingText?.trim() && !result.readingFiles?.length && (
                  <p className="text-xs font-semibold text-amber-700">El examen está cargado, pero falta la lectura.</p>
                )}

                {canReview && result && onMarkReviewed && !reviewed && (
                  <button
                    type="button"
                    disabled={reviewingKey === getStudyReviewKey(consultation.id, result.id)}
                    onClick={() => onMarkReviewed(consultation, result.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Stethoscope className="h-3.5 w-3.5" /> Marcar como revisado
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};
