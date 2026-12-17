import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, query, runTransaction, updateDoc, where, arrayUnion } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, FileText, Image as ImageIcon, UploadCloud } from 'lucide-react';
import { db, storage } from '../../firebase/config.ts';
import { Consultation, LabResultFile, Patient, StudyFile, StudyResult, UserProfile } from '../../types.ts';
import { gtDateToMs, msToGtDateStr } from '../../utils/gtTimezone.ts';
import {
  getLegacyStudyFiles,
  getStudyOrderKey,
  getStudyResultForOrder,
  getStudyStatus,
  getStudyOrders,
  studyStatusLabel,
  studyTypeLabel,
  StudyType,
} from '../../utils/studyResults.ts';

interface Props {
  patient: Patient;
  currentUser: UserProfile;
  appointmentId?: string;
  initialConsultationId?: string;
  onUpdated?: () => void;
}

const MAX_RESULT_SIZE = 10 * 1024 * 1024;

const todayGt = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });

const formatDate = (value?: number) => value
  ? new Date(value).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: 'short', year: 'numeric' })
  : 'Fecha no registrada';

const getResultType = (file: File): string | null => {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'application/pdf';
  if (file.type === 'image/jpeg' || /\.(jpe?g)$/.test(name)) return 'image/jpeg';
  if (file.type === 'image/png' || name.endsWith('.png')) return 'image/png';
  if (file.type === 'image/webp' || name.endsWith('.webp')) return 'image/webp';
  return null;
};

const hasValidFileSignature = async (file: File, type: string): Promise<boolean> => {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (type === 'application/pdf') return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte);
  if (type === 'image/webp') return new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF'
    && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP';
  return false;
};

const validateFile = async (file: File): Promise<{ mimeType: string; safeName: string } | null> => {
  const mimeType = getResultType(file);
  if (!mimeType) {
    toast.error('Seleccione un archivo PDF, JPG, PNG o WebP.');
    return null;
  }
  if (file.size > MAX_RESULT_SIZE) {
    toast.error('El archivo no puede superar 10 MB.');
    return null;
  }
  if (!await hasValidFileSignature(file, mimeType)) {
    toast.error('El contenido del archivo no coincide con el formato seleccionado.');
    return null;
  }
  return { mimeType, safeName: file.name.replace(/[^\w.\-]/g, '_') };
};

const orderedExams = (consultation: Consultation): string[] => {
  const all = [
    ...(consultation.exams || []),
    ...(consultation.referralGroups || []).flatMap(group => group.exams || []),
    ...(consultation.resonanceOrders || []).map(order => order.examName || ''),
    ...(consultation.eegOrders || []).map(order => order.examName || ''),
  ];
  return [...new Set(all.map(name => name.trim()).filter(Boolean))];
};

const labExamsFor = (consultation: Consultation): string[] => {
  const all = [
    ...(consultation.exams || []),
    ...(consultation.referralGroups || []).flatMap(group => group.exams || []),
  ];
  return [...new Set(all.map(name => name.trim()).filter(Boolean))];
};

const statusClasses = (status: 'pendiente' | 'parcial' | 'completo') =>
  status === 'completo'
    ? 'bg-emerald-100 text-emerald-800'
    : status === 'parcial'
      ? 'bg-amber-100 text-amber-800'
      : 'bg-slate-100 text-slate-600';

const fileIcon = (mimeType: string) => mimeType?.startsWith('image/')
  ? <ImageIcon className="h-4 w-4" />
  : <FileText className="h-4 w-4" />;

const FileLink = ({ file }: { file: StudyFile }) => (
  <a href={file.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-sky-800 underline break-all">
    {fileIcon(file.mimeType)}
    {file.name}
  </a>
);

const LegacyFileLink = ({ file }: { file: LabResultFile }) => (
  <a href={file.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-sky-800 underline break-all">
    {fileIcon(file.type)}
    {file.name}
    <span className="text-[10px] text-slate-400 no-underline">(legado)</span>
  </a>
);

interface StudyCardProps {
  consultation: Consultation;
  patient: Patient;
  currentUser: UserProfile;
  type: StudyType;
  order: any;
  index: number;
  onUpdated: () => void;
}

const StudyOrderCard: React.FC<StudyCardProps> = ({ consultation, patient, currentUser, type, order, index, onUpdated }) => {
  const result = getStudyResultForOrder(consultation, type, order, index);
  const legacyFiles = getLegacyStudyFiles(consultation, type, order.examName);
  const [examDate, setExamDate] = useState(result?.examDate ? msToGtDateStr(result.examDate) : todayGt());
  const [examFile, setExamFile] = useState<File | null>(null);
  const [readingText, setReadingText] = useState(result?.readingText || '');
  const [readingFile, setReadingFile] = useState<File | null>(null);
  const [savingExam, setSavingExam] = useState(false);
  const [savingReading, setSavingReading] = useState(false);

  useEffect(() => {
    if (result?.id) {
      setExamDate(result.examDate ? msToGtDateStr(result.examDate) : todayGt());
      setReadingText(result.readingText || '');
    }
  }, [result?.id]);

  const status = getStudyStatus(result, type);
  const orderKey = getStudyOrderKey(type, order, index);
  const inputId = `${consultation.id}-${orderKey}-${type}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const storageOrderKey = orderKey.replace(/[^a-zA-Z0-9_-]/g, '_');

  const uploadExam = async () => {
    if (!examDate) { toast.error('Indique la fecha en que se realizó el examen.'); return; }
    if (!examFile) { toast.error('Seleccione el archivo del examen.'); return; }
    const validated = await validateFile(examFile);
    if (!validated) return;
    setSavingExam(true);
    try {
      const path = `patients/${patient.id}/study-results/${consultation.id}/${type}/${storageOrderKey}/${Date.now()}_${validated.safeName}`;
      const storageRef = ref(storage, path);
      await uploadBytes(storageRef, examFile, { contentType: validated.mimeType });
      const file: StudyFile = {
        name: examFile.name,
        url: await getDownloadURL(storageRef),
        mimeType: validated.mimeType,
        uploadedAt: Date.now(),
        uploadedBy: currentUser.name,
      };
      const examDateMs = gtDateToMs(examDate) || Date.now();
      const consultationRef = doc(db, 'consultations', consultation.id!);
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(consultationRef);
        if (!snapshot.exists()) throw new Error('La consulta ya no existe.');
        const current = (snapshot.data().studyResults || []) as StudyResult[];
        const existingIndex = current.findIndex(item =>
          item.id === result?.id || (item.studyType === type && item.orderId === (result?.orderId || orderKey))
        );
        let next: StudyResult[];
        if (existingIndex >= 0) {
          next = current.map((item, i) => i === existingIndex
            ? { ...item, examDate: examDateMs, examFiles: [...(item.examFiles || []), file] }
            : item);
        } else {
          next = [...current, {
            id: `study-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            studyType: type,
            orderId: orderKey,
            examName: order.examName || (type === 'resonancia' ? 'Resonancia' : 'EEG'),
            examDate: examDateMs,
            examFiles: [file],
            readingText: '',
            readingFiles: [],
            uploadedAt: Date.now(),
            uploadedBy: currentUser.name,
          }];
        }
        transaction.update(consultationRef, { studyResults: next });
      });
      setExamFile(null);
      const input = document.getElementById(inputId) as HTMLInputElement | null;
      if (input) input.value = '';
      toast.success(type === 'eeg' ? 'Examen EEG guardado. Puede agregar la lectura.' : 'Resultado de resonancia guardado.');
      onUpdated();
    } catch (error) {
      console.error(error);
      toast.error('No se pudo guardar el examen.');
    } finally {
      setSavingExam(false);
    }
  };

  const saveReading = async () => {
    if (!result?.id) { toast.error('Primero suba el examen EEG.'); return; }
    if (!readingText.trim() && !readingFile) { toast.error('Escriba la lectura o adjunte el PDF de lectura.'); return; }
    setSavingReading(true);
    try {
      let file: StudyFile | null = null;
      if (readingFile) {
        const validated = await validateFile(readingFile);
        if (!validated) return;
        const path = `patients/${patient.id}/study-results/${consultation.id}/${type}/${storageOrderKey}/lectura/${Date.now()}_${validated.safeName}`;
        const storageRef = ref(storage, path);
        await uploadBytes(storageRef, readingFile, { contentType: validated.mimeType });
        file = {
          name: readingFile.name,
          url: await getDownloadURL(storageRef),
          mimeType: validated.mimeType,
          uploadedAt: Date.now(),
          uploadedBy: currentUser.name,
        };
      }
      const consultationRef = doc(db, 'consultations', consultation.id!);
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(consultationRef);
        if (!snapshot.exists()) throw new Error('La consulta ya no existe.');
        const current = (snapshot.data().studyResults || []) as StudyResult[];
        const next = current.map(item => item.id === result.id
          ? {
              ...item,
              readingText: readingText.trim(),
              readingFiles: file ? [...(item.readingFiles || []), file] : (item.readingFiles || []),
            }
          : item);
        transaction.update(consultationRef, { studyResults: next });
      });
      setReadingFile(null);
      const input = document.getElementById(`${inputId}-reading`) as HTMLInputElement | null;
      if (input) input.value = '';
      toast.success('Lectura del EEG guardada.');
      onUpdated();
    } catch (error) {
      console.error(error);
      toast.error('No se pudo guardar la lectura.');
    } finally {
      setSavingReading(false);
    }
  };

  const displayStatus = status === 'pendiente' && legacyFiles.length > 0 ? 'completo' : status;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${type === 'eeg' ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800'}`}>
              {studyTypeLabel(type)}
            </span>
            <p className="font-bold text-slate-800">{order.examName || studyTypeLabel(type)}</p>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {order.probableDiagnosis ? `Diagnóstico probable: ${order.probableDiagnosis}` : 'Sin diagnóstico probable'}
            {type === 'eeg' && order.duration ? ` · ${order.duration}` : ''}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClasses(displayStatus)}`}>
          {displayStatus === 'completo' ? (legacyFiles.length > 0 && !result ? 'Cargado (legado)' : 'Completo') : studyStatusLabel(displayStatus)}
        </span>
      </div>

      {(result?.examFiles?.length || legacyFiles.length) > 0 && (
        <div className="space-y-1 rounded-lg bg-slate-50 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Examen</p>
          {result?.examFiles?.map(file => <FileLink key={`${file.url}-${file.uploadedAt}`} file={file} />)}
          {legacyFiles.map((file, i) => <LegacyFileLink key={`${file.url}-${i}`} file={file} />)}
          {result?.examDate && <p className="text-[10px] text-slate-500">Fecha del examen: {formatDate(result.examDate)}</p>}
        </div>
      )}

      {type === 'eeg' && (result?.readingText?.trim() || result?.readingFiles?.length) && (
        <div className="space-y-1 rounded-lg bg-violet-50 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-violet-700">Lectura</p>
          {result?.readingText && <p className="whitespace-pre-line text-sm text-slate-800">{result.readingText}</p>}
          {result?.readingFiles?.map(file => <FileLink key={`${file.url}-${file.uploadedAt}`} file={file} />)}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-700">Fecha del examen
          <input type="date" value={examDate} max={todayGt()} onChange={event => setExamDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <label className="text-xs font-semibold text-slate-700">{type === 'eeg' ? 'Archivo del examen EEG' : 'Archivo de resonancia'}
          <input id={inputId} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={event => setExamFile(event.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
        </label>
      </div>
      <button type="button" disabled={savingExam} onClick={uploadExam} className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
        <UploadCloud className="h-4 w-4" /> {savingExam ? 'Guardando…' : result?.examFiles?.length ? 'Agregar otro archivo' : 'Subir examen'}
      </button>

      {type === 'eeg' && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <label className="block text-xs font-semibold text-slate-700">Lectura / interpretación del EEG
            <textarea rows={3} value={readingText} onChange={event => setReadingText(event.target.value)} placeholder="Texto de la lectura del EEG…" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">PDF de la lectura (opcional)
            <input id={`${inputId}-reading`} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={event => setReadingFile(event.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
          </label>
          <button type="button" disabled={savingReading || !result} onClick={saveReading} className="inline-flex items-center gap-2 rounded-lg border border-violet-300 bg-violet-50 px-3 py-2 text-sm font-bold text-violet-800 disabled:cursor-not-allowed disabled:opacity-50">
            <CheckCircle2 className="h-4 w-4" /> {savingReading ? 'Guardando…' : 'Guardar lectura'}
          </button>
          {!result && <p className="text-xs text-amber-700">Primero suba el examen EEG para habilitar la lectura.</p>}
        </div>
      )}
    </div>
  );
};

export const LabResultsManager: React.FC<Props> = ({ patient, currentUser, appointmentId, initialConsultationId, onUpdated }) => {
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [consultationId, setConsultationId] = useState(initialConsultationId || '');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [labExam, setLabExam] = useState('');
  const [labDate, setLabDate] = useState(todayGt());
  const [labFile, setLabFile] = useState<File | null>(null);
  const [savingLab, setSavingLab] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const snapshot = await getDocs(query(collection(db, 'consultations'), where('patientId', '==', patient.id)));
      const available = snapshot.docs
        .map(item => ({ id: item.id, ...item.data() } as Consultation))
        .filter(item => ['finished', 'delivered'].includes(item.status) && orderedExams(item).length > 0)
        .sort((a, b) => b.date - a.date);
      setConsultations(available);
      setConsultationId(current => {
        if (current && available.some(item => item.id === current)) return current;
        if (initialConsultationId && available.some(item => item.id === initialConsultationId)) return initialConsultationId;
        const matching = available.find(item => item.appointmentId === appointmentId);
        return matching?.id || available[0]?.id || '';
      });
    } catch (error) {
      console.error(error);
      setLoadError(true);
      toast.error('No se pudieron cargar los exámenes previos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setConsultationId(initialConsultationId || '');
    load();
  }, [patient.id, appointmentId, initialConsultationId]);

  const selected = consultations.find(item => item.id === consultationId);
  const labExams = useMemo(() => selected ? labExamsFor(selected) : [], [selected]);
  const studyOrders = selected ? getStudyOrders(selected) : [];

  const refresh = async () => {
    await load();
    onUpdated?.();
  };

  const uploadLab = async () => {
    if (!selected?.id || !labExam || !labFile) return;
    if (!labDate) { toast.error('Indique la fecha en que se realizó el examen.'); return; }
    const validated = await validateFile(labFile);
    if (!validated) return;
    setSavingLab(true);
    try {
      const path = `patients/${patient.id}/lab-results/${selected.id}/${Date.now()}_${validated.safeName}`;
      const storageRef = ref(storage, path);
      await uploadBytes(storageRef, labFile, { contentType: validated.mimeType });
      const result: LabResultFile = {
        examName: labExam,
        name: labFile.name,
        url: await getDownloadURL(storageRef),
        type: validated.mimeType,
        uploadedAt: Date.now(),
        uploadedBy: currentUser.name,
        examType: 'laboratorio',
        examDate: gtDateToMs(labDate) || Date.now(),
      };
      await updateDoc(doc(db, 'consultations', selected.id), { labResults: arrayUnion(result) });
      setLabFile(null);
      const input = document.getElementById('lab-result-file') as HTMLInputElement | null;
      if (input) input.value = '';
      toast.success('Resultado de laboratorio guardado.');
      await refresh();
    } catch (error) {
      console.error(error);
      toast.error('No se pudo subir el resultado.');
    } finally {
      setSavingLab(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4" aria-label="Resultados de exámenes y estudios">
      <div>
        <h3 className="font-bold text-slate-800">Resultados de exámenes y estudios</h3>
        <p className="text-sm text-slate-600">Registre la fecha del examen, el tipo de estudio y los archivos. En EEG, cargue también la lectura.</p>
      </div>

      {loading && <p className="text-sm text-slate-600">Cargando consultas y exámenes…</p>}
      {!loading && loadError && <p role="alert" className="text-sm font-semibold text-red-700">No se pudieron consultar los exámenes. Cierre y vuelva a abrir esta ventana.</p>}
      {!loading && !loadError && consultations.length === 0 && <p className="text-sm text-amber-800">Este paciente no tiene consultas finalizadas con exámenes solicitados.</p>}

      {!loading && !loadError && consultations.length > 0 && (
        <>
          <label className="block text-sm font-semibold text-slate-700">Consulta
            <select className="mt-1 w-full border rounded-lg p-2" value={consultationId} onChange={event => { setConsultationId(event.target.value); setLabExam(''); }}>
              <option value="">Seleccione la consulta</option>
              {consultations.map(item => <option key={item.id} value={item.id}>{new Date(item.date).toLocaleDateString('es-GT')} · {item.doctorName}</option>)}
            </select>
          </label>

          {selected && (
            <>
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-800">Laboratorio: {labExams.length}</span>
                <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-800">Resonancias: {selected.resonanceOrders?.length || 0}</span>
                <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">EEG: {selected.eegOrders?.length || 0}</span>
              </div>

              {labExams.length > 0 && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-sky-700" />
                    <h4 className="font-bold text-sky-900">Laboratorio</h4>
                  </div>
                  <label className="block text-xs font-semibold text-slate-700">Examen
                    <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" value={labExam} onChange={event => setLabExam(event.target.value)}>
                      <option value="">Seleccione el examen</option>
                      {labExams.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-700">Fecha del examen
                      <input type="date" value={labDate} max={todayGt()} onChange={event => setLabDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="text-xs font-semibold text-slate-700">Archivo
                      <input id="lab-result-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={event => setLabFile(event.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
                    </label>
                  </div>
                  {selected.labResults?.filter(result => result.examName === labExam).map((result, index) => (
                    <div key={`${result.url}-${index}`} className="flex flex-wrap items-center gap-2">
                      <a href={result.url} target="_blank" rel="noopener noreferrer" className="text-sm text-sky-800 underline break-all">{result.name}</a>
                      <span className="text-[10px] text-slate-500">{result.examDate ? formatDate(result.examDate) : 'Fecha no registrada'}</span>
                    </div>
                  ))}
                  <button type="button" disabled={!labExam || !labFile || savingLab} onClick={uploadLab} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
                    <UploadCloud className="h-4 w-4" /> {savingLab ? 'Guardando…' : 'Subir resultado'}
                  </button>
                </div>
              )}

              {studyOrders.filter(item => item.type === 'resonancia').length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-sky-700" />
                    <h4 className="font-bold text-slate-800">Resonancia</h4>
                    <span className="text-xs text-slate-500">Sin lectura</span>
                  </div>
                  {studyOrders.filter(item => item.type === 'resonancia').map(item => (
                    <StudyOrderCard key={getStudyOrderKey(item.type, item.order, item.index)} consultation={selected} patient={patient} currentUser={currentUser} type="resonancia" order={item.order} index={item.index} onUpdated={refresh} />
                  ))}
                </div>
              )}

              {studyOrders.filter(item => item.type === 'eeg').length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-violet-700" />
                    <h4 className="font-bold text-slate-800">EEG</h4>
                    <span className="text-xs text-slate-500">Examen + lectura</span>
                  </div>
                  {studyOrders.filter(item => item.type === 'eeg').map(item => (
                    <StudyOrderCard key={getStudyOrderKey(item.type, item.order, item.index)} consultation={selected} patient={patient} currentUser={currentUser} type="eeg" order={item.order} index={item.index} onUpdated={refresh} />
                  ))}
                </div>
              )}

              {labExams.length === 0 && studyOrders.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Esta consulta no tiene exámenes pendientes de cargar.</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
};
