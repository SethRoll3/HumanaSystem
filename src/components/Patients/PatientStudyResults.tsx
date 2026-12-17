import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Consultation, Patient } from '../../types';
import { StudyResultsList } from './StudyResultsList';

export const PatientStudyResults = ({ patient }: { patient: Patient }) => {
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDocs(query(collection(db, 'consultations'), where('patientId', '==', patient.id)))
      .then(snapshot => {
        if (!active) return;
        const available = snapshot.docs
          .map(item => ({ id: item.id, ...item.data() } as Consultation))
          .filter(item => ['finished', 'delivered'].includes(item.status))
          .filter(item => (item.resonanceOrders?.length || 0) + (item.eegOrders?.length || 0) + (item.studyResults?.length || 0) > 0)
          .sort((a, b) => b.date - a.date);
        setConsultations(available);
      })
      .catch(() => { if (active) setConsultations([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [patient.id]);

  if (loading) return <p className="text-sm text-slate-500">Cargando resultados de estudios…</p>;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="mb-1 font-bold text-slate-800">Resultados de resonancia y EEG</h3>
      <p className="mb-3 text-sm text-slate-500">Solo lectura. La carga la realiza recepción o administración.</p>
      <StudyResultsList consultations={consultations} showPatient={false} />
    </section>
  );
};
