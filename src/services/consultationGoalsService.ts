import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { AnnualConsultationGoals, ConsultationTypeGoals, SpecialtyMonthlyGoal } from '../types';

const COLLECTION = 'system_settings';
const getDocumentId = (year: number) => `consultation_goals_${year}`;

// Especialidades por defecto (basado en Meta 2026.xlsx)
export const OBJETIVO_SPECIALTIES = ['Epilepsia', 'Parkinson', 'Dolor', 'Tumor'];
export const DERIVADA_SPECIALTIES = ['Neurología', 'Fisioterapia', 'Nutrición', 'Psiquiatría', 'Psicología', 'Neuropsicología', 'Medicina Interna'];

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export { MONTHS };

// Crear estructura vacía para un año
export function createEmptyGoals(year: number): AnnualConsultationGoals {
  const createTypeGoals = (): ConsultationTypeGoals => ({
    total: new Array(12).fill(0),
    specialties: [
      ...OBJETIVO_SPECIALTIES.map(s => ({ specialty: s, category: 'objetivo' as const, values: new Array(12).fill(0) })),
      ...DERIVADA_SPECIALTIES.map(s => ({ specialty: s, category: 'derivada' as const, values: new Array(12).fill(0) })),
    ],
  });

  return {
    year,
    primeraConsulta: createTypeGoals(),
    reconsulta: createTypeGoals(),
  };
}

// Validar que los valores sean números >= 0
function validateGoals(goals: AnnualConsultationGoals): void {
  if (!Number.isInteger(goals.year) || goals.year < 2000 || goals.year > 2200) {
    throw new Error('Seleccione un año válido.');
  }

  const validateType = (type: ConsultationTypeGoals, label: string) => {
    type.total.forEach((v, i) => {
      if (!Number.isFinite(v) || v < 0) {
        throw new Error(`Valor inválido en ${label} total mes ${MONTHS[i]}.`);
      }
    });
    type.specialties.forEach(sp => {
      sp.values.forEach((v, i) => {
        if (!Number.isFinite(v) || v < 0) {
          throw new Error(`Valor inválido en ${label} - ${sp.specialty} mes ${MONTHS[i]}.`);
        }
      });
    });
  };

  validateType(goals.primeraConsulta, 'Primera Consulta');
  validateType(goals.reconsulta, 'Reconsulta');
}

// Calcular totales automáticamente (suma de especialidades por mes)
export function calculateTotals(type: ConsultationTypeGoals): number[] {
  const totals = new Array(12).fill(0);
  type.specialties.forEach(sp => {
    sp.values.forEach((v, i) => {
      totals[i] += v;
    });
  });
  return totals;
}

export const consultationGoalsService = {
  async get(year: number): Promise<AnnualConsultationGoals | null> {
    const ref = doc(db, COLLECTION, getDocumentId(year));
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) return null;
    return { id: snapshot.id, ...(snapshot.data() as Omit<AnnualConsultationGoals, 'id'>) };
  },

  async set(goals: AnnualConsultationGoals, userName: string): Promise<void> {
    validateGoals(goals);

    // GUARDAR TOTALES TAL CUAL los ingresó el usuario (NO recalcular)
    const dataToSave = {
      ...goals,
      updatedAt: Date.now(),
      updatedBy: userName,
    };

    await setDoc(doc(db, COLLECTION, getDocumentId(goals.year)), dataToSave, { merge: true });
  },

  // Obtener desglose para un mes específico (0-indexed)
  getMonthlyBreakdown(goals: AnnualConsultationGoals, monthIndex: number) {
    const getForType = (type: ConsultationTypeGoals) => ({
      total: type.total[monthIndex] || 0,
      objetivo: type.specialties
        .filter(s => s.category === 'objetivo')
        .map(s => ({ specialty: s.specialty, value: s.values[monthIndex] || 0 })),
      derivada: type.specialties
        .filter(s => s.category === 'derivada')
        .map(s => ({ specialty: s.specialty, value: s.values[monthIndex] || 0 })),
    });

    return {
      month: MONTHS[monthIndex],
      primeraConsulta: getForType(goals.primeraConsulta),
      reconsulta: getForType(goals.reconsulta),
    };
  },

  // Obtener el total anual por tipo de consulta
  getAnnualTotals(goals: AnnualConsultationGoals) {
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    return {
      primeraConsulta: sum(goals.primeraConsulta.total),
      reconsulta: sum(goals.reconsulta.total),
      total: sum(goals.primeraConsulta.total) + sum(goals.reconsulta.total),
    };
  },
};
