import { Consultation, SpecialtyCategory } from '../types';
import { OBJETIVO_SPECIALTIES, DERIVADA_SPECIALTIES } from '../services/consultationGoalsService';

// Detectar especialidad desde diagnóstico o motivo de consulta
export function detectSpecialty(consultation: Consultation): string {
  const text = `${consultation.diagnosis || ''} ${consultation.reasonForConsultation || ''}`.toLowerCase();

  // OBJETIVO
  if (/epileps|crisis|convul|epil/.test(text)) return 'Epilepsia';
  if (/parkinson|temblor|rigidez|acines/.test(text)) return 'Parkinson';
  if (/dolor|cefalea|migra|neuralgia|lumbalgia|cervicalgia|fibromialgia/.test(text)) return 'Dolor';
  if (/tumor|glioma|meningioma|masa|neoplasia|metastasis|astrocitoma/.test(text)) return 'Tumor';

  // DERIVADA
  if (/fisioterapia|rehabilitacion|fisica|kinesiolog/.test(text)) return 'Fisioterapia';
  if (/nutricion|nutricional|dieta|obesidad|desnutricion/.test(text)) return 'Nutrición';
  if (/psiquiatr|ansiedad|depresion|esquizofrenia|bipolar|trastorno del animo/.test(text)) return 'Psiquiatría';
  if (/psicolog|terapia|conductual|cognitivo conductual/.test(text)) return 'Psicología';
  if (/neuropsicol|cognitiv|memoria|demencia|alzheimer|deterioro cognitivo/.test(text)) return 'Neuropsicología';
  if (/medicina interna|medico interno|hipertension|diabetes|endocrino/.test(text)) return 'Medicina Interna';

  // Default: Neurología (derivada)
  return 'Neurología';
}

export function detectCategory(specialty: string): SpecialtyCategory {
  return (OBJETIVO_SPECIALTIES as string[]).includes(specialty) ? 'objetivo' : 'derivada';
}

export interface SpecialtyMonthlyCount {
  specialty: string;
  category: SpecialtyCategory;
  monthlyCounts: number[]; // 12 meses (Ene-Dic), index 0 = Enero
}

export interface ConsultationCountsByType {
  total: number[]; // 12 totales mensuales
  specialties: SpecialtyMonthlyCount[];
}

export interface RealConsultationCounts {
  year: number;
  primeraConsulta: ConsultationCountsByType;
  reconsulta: ConsultationCountsByType;
}

/**
 * Analiza todas las consultas de un año y cuenta por tipo (Primera/Reconsulta),
 * especialidad y mes. Devuelve la estructura lista para comparar con las metas.
 */
export function analyzeConsultationCounts(
  consultations: Consultation[],
  year: number
): RealConsultationCounts {
  // Inicializar estructura
  const createTypeCounts = (): ConsultationCountsByType => ({
    total: new Array(12).fill(0),
    specialties: [
      ...OBJETIVO_SPECIALTIES.map(s => ({ specialty: s, category: 'objetivo' as const, monthlyCounts: new Array(12).fill(0) })),
      ...DERIVADA_SPECIALTIES.map(s => ({ specialty: s, category: 'derivada' as const, monthlyCounts: new Array(12).fill(0) })),
    ],
  });

  const counts: RealConsultationCounts = {
    year,
    primeraConsulta: createTypeCounts(),
    reconsulta: createTypeCounts(),
  };

  // Analizar cada consulta
  consultations.forEach(c => {
    if (!c.date) return;
    const cDate = new Date(c.date);
    if (cDate.getFullYear() !== year) return;

    const monthIndex = cDate.getMonth(); // 0-11
    const typeKey = c.consultationType === 'Nueva' ? 'primeraConsulta' : 'reconsulta';
    const specialty = detectSpecialty(c);
    const typeData = counts[typeKey];

    // Incrementar total mensual
    typeData.total[monthIndex] += 1;

    // Incrementar contador de especialidad
    const spData = typeData.specialties.find(s => s.specialty === specialty);
    if (spData) {
      spData.monthlyCounts[monthIndex] += 1;
    }
  });

  return counts;
}

/**
 * Analiza consultas de un rango de fechas específico y cuenta por especialidad.
 * Útil para ver el desglose de un mes específico.
 */
export function analyzeConsultationsInRange(
  consultations: Consultation[],
  startDate: string,
  endDate: string
): Record<string, number> {
  const counts: Record<string, number> = {};

  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const start = new Date(sy, (sm || 1) - 1, sd || 1);
  const end = new Date(ey, (em || 1) - 1, ed || 1, 23, 59, 59);

  consultations.forEach(c => {
    if (!c.date) return;
    const cDate = new Date(c.date);
    if (cDate < start || cDate > end) return;

    const specialty = detectSpecialty(c);
    counts[specialty] = (counts[specialty] || 0) + 1;
  });

  return counts;
}
