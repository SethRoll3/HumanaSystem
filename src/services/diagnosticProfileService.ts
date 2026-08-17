import { collection, getDocs, setDoc, doc, updateDoc, deleteDoc, orderBy, query, Timestamp } from 'firebase/firestore';
import { db } from '../firebase/config';

const COLLECTION = 'diagnostic_profiles';

export interface DiagnosticProfileDoc {
  id: string;
  name: string;
  isCore: boolean;
  exams: string[];
  order: number;
  createdAt?: any;
  updatedAt?: any;
}

export const getDiagnosticProfiles = async (): Promise<DiagnosticProfileDoc[]> => {
  try {
    const q = query(collection(db, COLLECTION), orderBy('order', 'asc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as DiagnosticProfileDoc));
  } catch (e) {
    console.error('Error fetching diagnostic profiles:', e);
    return [];
  }
};

export const updateDiagnosticProfile = async (profileId: string, exams: string[]): Promise<void> => {
  await updateDoc(doc(db, COLLECTION, profileId), { exams, updatedAt: Timestamp.now() });
};

export const createDiagnosticProfile = async (name: string, isCore: boolean, order: number): Promise<string> => {
  const id = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  await setDoc(doc(db, COLLECTION, id), {
    name, isCore, exams: [], order,
    createdAt: Timestamp.now(),
  });
  return id;
};

export const deleteDiagnosticProfile = async (profileId: string): Promise<void> => {
  await deleteDoc(doc(db, COLLECTION, profileId));
};

export const addExamToProfile = async (profileId: string, exam: string): Promise<void> => {
  const profiles = await getDiagnosticProfiles();
  const profile = profiles.find(p => p.id === profileId);
  if (!profile) return;
  if (profile.exams.includes(exam)) return;
  await updateDoc(doc(db, COLLECTION, profileId), {
    exams: [...profile.exams, exam],
    updatedAt: Timestamp.now()
  });
};

export const removeExamFromProfile = async (profileId: string, exam: string): Promise<void> => {
  const profiles = await getDiagnosticProfiles();
  const profile = profiles.find(p => p.id === profileId);
  if (!profile) return;
  await updateDoc(doc(db, COLLECTION, profileId), {
    exams: profile.exams.filter((e: string) => e !== exam),
    updatedAt: Timestamp.now()
  });
};

// Seed data for initial insertion
const SEED_DATA: Omit<DiagnosticProfileDoc, 'id'>[] = [
  // Perfiles (placeholders)
  { name: 'Epilepsia', isCore: true, order: 1, exams: ['[PENDIENTE - Mirna definirá los exámenes]'] },
  { name: 'Parkinson', isCore: true, order: 2, exams: ['[PENDIENTE - Mirna definirá los exámenes]'] },
  { name: 'Dolor', isCore: true, order: 3, exams: ['[PENDIENTE - Mirna definirá los exámenes]'] },
  { name: 'Tumores Cerebrales', isCore: true, order: 4, exams: ['[PENDIENTE - Mirna definirá los exámenes]'] },
  // 13 PDF profiles
  { name: 'Coagulación', isCore: false, order: 5, exams: ['TIEMPO DE PROTROMBINA (T.P.)', 'TIEMPO DE TROMBOPLASTINA PARCIAL (T.T.P.)', 'TIEMPO DE TROMBINA (T.T.)'] },
  { name: 'Chequeo General', isCore: false, order: 6, exams: ['HEMATOLOGÍA COMPLETA', 'GLUCOSA EN AYUNAS', 'PERFIL DE LÍPIDOS', 'ÁCIDO ÚRICO', 'NITRÓGENO DE UREA', 'CREATININA', 'ORINA COMPLETA', 'ANÁLISIS COMPLETO DE HECES'] },
  { name: 'Climaterio', isCore: false, order: 7, exams: ['FSH (HORMONA FOLÍCULO ESTIMULANTE)', 'ESTRADIOL', 'T3', 'T4', 'TSH', 'VITAMINA D'] },
  { name: 'Diabetes 1', isCore: false, order: 8, exams: ['GLUCOSA EN AYUNAS', 'COLESTEROL', 'TRIGLICÉRIDOS', 'HEMOGLOBINA GLICOSILADA', 'ORINA COMPLETA'] },
  { name: 'Diabetes 2', isCore: false, order: 9, exams: ['GLUCOSA EN AYUNAS', 'GLUCOSA POST PRANDIAL (2 HR.)', 'PERFIL DE LÍPIDOS', 'CREATININA', 'HEMOGLOBINA GLICOSILADA', 'ORINA COMPLETA', 'MICROALBUMINA'] },
  { name: 'Hepático', isCore: false, order: 10, exams: ['BILIRRUBINAS', 'PROTEINAS TOTALES', 'ALBÚMINA', 'FOSFATASA ALCALINA (FAL)', 'TRANS. GLUTÁMICO OXALACÉTICA (TGO) (ASAT)', 'TRANS. GLUTÁMICO PIRÚVICA (TGP) (ALAT)', 'DESHIDROGENASA LÁCTICA', 'GAMA GLUTAMIL TRANSFERASA (GGT)'] },
  { name: 'Hipertensión Arterial', isCore: false, order: 11, exams: ['ORINA COMPLETA', 'GLUCOSA EN AYUNAS', 'CREATININA', 'PERFIL DE LÍPIDOS', 'SODIO Y POTASIO', 'HEMATOLOGÍA COMPLETA', 'MICROALBUMINA'] },
  { name: 'Hormonal Femenino', isCore: false, order: 12, exams: ['FSH (HORMONA FOLÍCULO ESTIMULANTE)', 'LH (HORMONA LUTEINIZANTE)', 'ESTRADIOL', 'PROLACTINA', 'PROGESTERONA'] },
  { name: 'Preoperatorio 1', isCore: false, order: 13, exams: ['HEMATOLOGÍA COMPLETA', 'ORINA COMPLETA', 'ANÁLISIS COMPLETO DE HECES', 'TIEMPO DE PROTROMBINA (T.P.)', 'TIEMPO DE TROMBOPLASTINA PARCIAL (T.T.P.)', 'GLUCOSA EN AYUNAS', 'NITRÓGENO DE UREA', 'CREATININA', 'VDRL (CARDIOPILINA)'] },
  { name: 'Preoperatorio 2', isCore: false, order: 14, exams: ['HEMATOLOGÍA COMPLETA', 'ORINA COMPLETA', 'ANÁLISIS COMPLETO DE HECES', 'TIEMPO DE PROTROMBINA (T.P.)', 'TIEMPO DE TROMBOPLASTINA PARCIAL (T.T.P.)', 'GLUCOSA EN AYUNAS', 'NITRÓGENO DE UREA', 'CREATININA', 'VDRL (CARDIOPILINA)', 'SODIO Y POTASIO', 'CALCIO', 'MAGNESIO', 'BILIRRUBINAS', 'TRANS. GLUTÁMICO OXALACÉTICA (TGO) (ASAT)', 'TRANS. GLUTÁMICO PIRÚVICA (TGP) (ALAT)', 'FOSFATASA ALCALINA (FAL)'] },
  { name: 'Renal', isCore: false, order: 15, exams: ['NITRÓGENO DE UREA', 'CREATININA', 'ÁCIDO ÚRICO', 'ORINA COMPLETA'] },
  { name: 'Tiroideo 1', isCore: false, order: 16, exams: ['T3', 'T3 LIBRE', 'T4', 'T4 LIBRE', 'TSH'] },
  { name: 'Tiroideo 2', isCore: false, order: 17, exams: ['T3', 'T3 LIBRE', 'T4', 'T4 LIBRE', 'TSH', 'T3 RU (Captación de T3)', 'ANTICUERPOS MICROSONALES Y TIROGLOBULÍNICOS'] },
];

export const seedDiagnosticProfiles = async (): Promise<number> => {
  try {
    const existing = await getDocs(collection(db, COLLECTION));
    if (existing.docs.length > 0) return existing.docs.length;
    for (const p of SEED_DATA) {
      const id = p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
      await setDoc(doc(db, COLLECTION, id), { ...p, createdAt: Timestamp.now() });
    }
    return SEED_DATA.length;
  } catch (e) {
    console.error('Error seeding diagnostic profiles:', e);
    return 0;
  }
};
