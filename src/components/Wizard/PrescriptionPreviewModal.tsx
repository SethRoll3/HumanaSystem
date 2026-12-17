import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Download, Eye, Loader2, ShieldCheck, X } from 'lucide-react';

interface PrescriptionPreviewModalProps {
  open: boolean;
  onClose: () => void;
  onRetry: () => void;
  pdfUrl: string | null;
  loading: boolean;
  error: string | null;
  patientName?: string;
}

const buildDownloadName = (patientName?: string) => {
  const safeName = (patientName || 'paciente')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `Receta_${safeName || 'paciente'}.pdf`;
};

export const PrescriptionPreviewModal = ({
  open,
  onClose,
  onRetry,
  pdfUrl,
  loading,
  error,
  patientName,
}: PrescriptionPreviewModalProps) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 50);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const downloadName = buildDownloadName(patientName);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-stretch justify-center bg-slate-950/70 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prescription-preview-title"
        className="flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:h-[90vh] sm:rounded-2xl sm:ring-1 sm:ring-black/10"
      >
        <div className="h-1 w-full bg-gradient-to-r from-brand-600 via-violet-500 to-brand-400" />

        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="rounded-xl bg-brand-50 p-2 text-brand-700 ring-1 ring-brand-100">
              <Eye className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="prescription-preview-title" className="text-lg font-bold text-slate-900">
                  Vista previa de la receta
                </h2>
                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700 ring-1 ring-brand-100">
                  Vista previa
                </span>
              </div>
              <p className="mt-0.5 truncate text-sm text-slate-500">
                {patientName ? `${patientName} · ` : ''}Así se verá el PDF. No se guarda ni se envía.
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex-1 overflow-hidden bg-slate-100 p-2 sm:p-4">
          {loading ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-slate-200 bg-white">
              <div className="rounded-2xl bg-brand-50 p-4 text-brand-600 ring-1 ring-brand-100">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
              <p className="mt-4 text-sm font-bold text-slate-800">Generando vista previa…</p>
              <p className="mt-1 text-xs text-slate-500">Esto puede tardar unos segundos.</p>
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-rose-200 bg-white p-6 text-center">
              <div className="rounded-2xl bg-rose-50 p-3 text-rose-500 ring-1 ring-rose-100">
                <AlertTriangle className="h-8 w-8" />
              </div>
              <p className="mt-4 text-base font-bold text-slate-900">No se pudo generar la vista previa</p>
              <p className="mt-1 max-w-md text-sm text-slate-500">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                Reintentar
              </button>
            </div>
          ) : pdfUrl ? (
            <iframe
              key={pdfUrl}
              src={`${pdfUrl}#toolbar=0&navpanes=0&view=FitH`}
              title="Vista previa de la receta en PDF"
              className="h-full w-full rounded-xl border border-slate-200 bg-white shadow-sm"
            />
          ) : (
            <div className="flex h-full items-center justify-center rounded-xl border border-slate-200 bg-white text-sm text-slate-500">
              Sin vista previa disponible.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Documento de vista previa; no modifica la consulta.
          </p>
          <div className="flex items-center gap-2">
            {pdfUrl && (
              <a
                href={pdfUrl}
                download={downloadName}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                Descargar
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-slate-800"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
