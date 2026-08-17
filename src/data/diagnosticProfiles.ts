/**
 * Perfiles Diagnosticos del Hospital Herrera Llerandi.
 * CORE_PROFILES = Perfiles (editables por admin via Firestore)
 * PDF_PROFILES = Subperfiles (editables por admin via Firestore)
 * LAB_SUBCATEGORIES = Subcategorías genericas de laboratorio
 */

export interface DiagnosticProfile {
  id: string;
  name: string;
  isCore: boolean;
  exams: string[];
  order: number;
}

// --- LOS 4 GRANDES (PLACEHOLDERS - Mirna/Dr. Lara definiran los exams) ---
export const CORE_PROFILES: DiagnosticProfile[] = [
  { id: 'epilepsia', name: 'Epilepsia', isCore: true, order: 1, exams: ['[PENDIENTE - Mirna definira los examenes]'] },
  { id: 'parkinson', name: 'Parkinson', isCore: true, order: 2, exams: ['[PENDIENTE - Mirna definira los examenes]'] },
  { id: 'dolor', name: 'Dolor', isCore: true, order: 3, exams: ['[PENDIENTE - Mirna definira los examenes]'] },
  { id: 'tumores-cerebrales', name: 'Tumores Cerebrales', isCore: true, order: 4, exams: ['[PENDIENTE - Mirna definira los examenes]'] },
];

// --- 12 PERFILES DEL PDF (Hospital Herrera Llerandi) ---
export const PDF_PROFILES: DiagnosticProfile[] = [
  { id: 'coagulacion', name: 'Coagulación', isCore: false, order: 5, exams: ['TIEMPO DE PROTROMBINA (T.P.)', 'TIEMPO DE TROMBOPLASTINA PARCIAL (T.T.P.)', 'TIEMPO DE TROMBINA (T.T.)'] },
  { id: 'chequeo-general', name: 'Chequeo General', isCore: false, order: 6, exams: ['HEMATOLOGÍA COMPLETA', 'GLUCOSA EN AYUNAS', 'PERFIL DE LÍPIDOS', 'ÁCIDO ÚRICO', 'NITRÓGENO DE UREA', 'CREATININA', 'ORINA COMPLETA', 'ANÁLISIS COMPLETO DE HECES'] },
  { id: 'climaterio', name: 'Climaterio', isCore: false, order: 7, exams: ['FSH (HORMONA FOLÍCULO ESTIMULANTE)', 'ESTRADIOL', 'T3', 'T4', 'TSH', 'VITAMINA D'] },
  { id: 'diabetes-1', name: 'Diabetes 1', isCore: false, order: 8, exams: ['GLUCOSA EN AYUNAS', 'COLESTEROL', 'TRIGLICÉRIDOS', 'HEMOGLOBINA GLICOSILADA', 'ORINA COMPLETA'] },
  { id: 'diabetes-2', name: 'Diabetes 2', isCore: false, order: 9, exams: ['GLUCOSA EN AYUNAS', 'GLUCOSA POST PRANDIAL (2 HR.)', 'PERFIL DE LÍPIDOS', 'CREATININA', 'HEMOGLOBINA GLICOSILADA', 'ORINA COMPLETA', 'MICROALBUMINA'] },
  { id: 'hepatico', name: 'Hepático', isCore: false, order: 10, exams: ['BILIRRUBINAS', 'PROTEINAS TOTALES', 'ALBÚMINA', 'FOSFATASA ALCALINA (FAL)', 'TRANS. GLUTÁMICO OXALACÉTICA (TGO) (ASAT)', 'TRANS. GLUTÁMICO PIRÚVICA (TGP) (ALAT)', 'DESHIDROGENASA LÁCTICA', 'GAMA GLUTAMIL TRANSFERASA (GGT)'] },
  { id: 'hipertension-arterial', name: 'Hipertensión Arterial', isCore: false, order: 11, exams: ['ORINA COMPLETA', 'GLUCOSA EN AYUNAS', 'CREATININA', 'PERFIL DE LÍPIDOS', 'SODIO Y POTASIO', 'HEMATOLOGÍA COMPLETA', 'MICROALBUMINA'] },
  { id: 'hormonal-femenino', name: 'Hormonal Femenino', isCore: false, order: 12, exams: ['FSH (HORMONA FOLÍCULO ESTIMULANTE)', 'LH (HORMONA LUTEINIZANTE)', 'ESTRADIOL', 'PROLACTINA', 'PROGESTERONA'] },
  { id: 'preoperatorio-1', name: 'Preoperatorio 1', isCore: false, order: 13, exams: ['HEMATOLOGÍA COMPLETA', 'ORINA COMPLETA', 'ANÁLISIS COMPLETO DE HECES', 'TIEMPO DE PROTROMBINA (T.P.)', 'TIEMPO DE TROMBOPLASTINA PARCIAL (T.T.P.)', 'GLUCOSA EN AYUNAS', 'NITRÓGENO DE UREA', 'CREATININA', 'VDRL (CARDIOPILINA)'] },
  { id: 'preoperatorio-2', name: 'Preoperatorio 2', isCore: false, order: 14, exams: ['HEMATOLOGÍA COMPLETA', 'ORINA COMPLETA', 'ANÁLISIS COMPLETO DE HECES', 'TIEMPO DE PROTROMBINA (T.P.)', 'TIEMPO DE TROMBOPLASTINA PARCIAL (T.T.P.)', 'GLUCOSA EN AYUNAS', 'NITRÓGENO DE UREA', 'CREATININA', 'VDRL (CARDIOPILINA)', 'SODIO Y POTASIO', 'CALCIO', 'MAGNESIO', 'BILIRRUBINAS', 'TRANS. GLUTÁMICO OXALACÉTICA (TGO) (ASAT)', 'TRANS. GLUTÁMICO PIRÚVICA (TGP) (ALAT)', 'FOSFATASA ALCALINA (FAL)'] },
  { id: 'renal', name: 'Renal', isCore: false, order: 15, exams: ['NITRÓGENO DE UREA', 'CREATININA', 'ÁCIDO ÚRICO', 'ORINA COMPLETA'] },
  { id: 'tiroideo-1', name: 'Tiroideo 1', isCore: false, order: 16, exams: ['T3', 'T3 LIBRE', 'T4', 'T4 LIBRE', 'TSH'] },
  { id: 'tiroideo-2', name: 'Tiroideo 2', isCore: false, order: 17, exams: ['T3', 'T3 LIBRE', 'T4', 'T4 LIBRE', 'TSH', 'T3 RU (Captación de T3)', 'ANTICUERPOS MICROSONALES Y TIROGLOBULÍNICOS'] },
];

// --- TODOS LOS PERFILES COMBINADOS ---
export const ALL_PROFILES: DiagnosticProfile[] = [...CORE_PROFILES, ...PDF_PROFILES];

// --- SUBCATEGORÍAS DE LABORATORIO (genéricas) ---
export const LAB_SUBCATEGORIES: { title: string; items: string[] }[] = [
  {
    title: 'Función Hepática',
    items: ['TGO/ASAT', 'TGP/ALAT', 'GGT', 'Amonio', 'Fosfatasa Alcalina', 'Albumina', 'Bilirrubina Directa', 'Bilirrubina Indirecta', 'Bilirrubina Total', 'Proteínas Totales', 'Deshidrogenasa Láctica']
  },
  {
    title: 'Química Sanguínea',
    items: ['Glucosa en Ayunas', 'Glucosa Post Prandial', 'Creatinina', 'Nitrógeno de Urea (BUN)', 'Ácido Úrico', 'Sodio y Potasio', 'Calcio', 'Magnesio']
  },
  {
    title: 'Coagulación',
    items: ['Tiempo de Protrombina (T.P.)', 'Tiempo de Tromboplastina Parcial (T.T.P.)', 'Tiempo de Trombina (T.T.)', 'INR']
  },
  {
    title: 'Perfil Lipídico',
    items: ['Colesterol', 'Triglicéridos', 'HDL', 'VLDL', 'LDL']
  },
  {
    title: 'Tiroides',
    items: ['T3', 'T3 Libre', 'T4', 'T4 Libre', 'TSH', 'T3 RU (Captación de T3)', 'Anticuerpos Microsonales y Tiroglobulínicos']
  },
  {
    title: 'Vitaminas',
    items: ['Vitamina D', 'Vitamina B-12', 'Ácido Fólico', 'Ferritina']
  },
  {
    title: 'Hematología',
    items: ['Hematología Completa', 'Eritrosedimentación', 'Hemoglobina Glicosilada', 'Grupo Sanguíneo y RH', 'Hematocrito-Hemoglobina', 'Recuento de Reticulocitos']
  },
  {
    title: 'Niveles de Medicamentos',
    items: ['Ácido Valproico', 'Fenitoína', 'Carbamazepina', 'Carbonato de Litio']
  },
  {
    title: 'Orina',
    items: ['Orina Completa', 'Microalbumina']
  },
  {
    title: 'Heces',
    items: ['Análisis Completo de Heces', 'Heces Simples']
  },
  {
    title: 'Inmunología',
    items: ['VDRL (Cardiopilina)', 'VIH Antigeno/Anticuerpo (Cuarta generación)', 'Hepatitis B Antígeno de Superficie (HBsAg)', 'Hepatitis A IgM', 'Hepatitis C Anticuerpos']
  },
  {
    title: 'Hormonas',
    items: ['FSH (Hormona Foliculo Estimulante)', 'LH (Hormona Luteinizante)', 'Estradiol', 'Prolactina', 'Progesterona']
  },
];

// --- FUNCIONES AUXILIARES ---
const normalizeText = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function findProfileByName(name: string): DiagnosticProfile | undefined {
  const norm = normalizeText(name);
  return ALL_PROFILES.find(p => {
    const pNorm = normalizeText(p.name);
    return pNorm === norm || pNorm.includes(norm) || norm.includes(pNorm);
  });
}

export const PATHOLOGY_TO_PROFILE: Record<string, string> = {
  'Epilepsia': 'epilepsia',
  'Parkinson': 'parkinson',
  'Diabetes Mellitus Tipo 2': 'diabetes-2',
  'Hipertensión Arterial': 'hipertension-arterial',
  'Anemia Ferropénica': 'chequeo-general',
  'Control Prenatal (Primer Trimestre)': 'chequeo-general',
  'Infección Urinaria Recurrente': 'renal',
  'Síndrome Metabólico': 'diabetes-2',
};

export function suggestProfileForPathology(pathologyName: string): string | null {
  if (!pathologyName) return null;
  const direct = PATHOLOGY_TO_PROFILE[pathologyName];
  if (direct) return direct;
  const norm = normalizeText(pathologyName);
  for (const [key, profileId] of Object.entries(PATHOLOGY_TO_PROFILE)) {
    const keyNorm = normalizeText(key);
    if (norm.includes(keyNorm) || keyNorm.includes(norm)) return profileId;
  }
  return null;
}
