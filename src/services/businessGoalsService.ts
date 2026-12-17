import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { AnnualBusinessGoals } from '../types';
import { validateAnnualGoalValues } from '../utils/businessGoals';

const COLLECTION = 'system_settings';
const getDocumentId = (year: number) => `business_targets_${year}`;

const validateGoals = (goals: AnnualBusinessGoals) => {
  if (!Number.isInteger(goals.year) || goals.year < 2000 || goals.year > 2200) {
    throw new Error('Seleccione un año válido.');
  }
  const validationError = validateAnnualGoalValues(goals);
  if (validationError) throw new Error(validationError);
};

export const businessGoalsService = {
  async get(year: number): Promise<AnnualBusinessGoals | null> {
    const ref = doc(db, COLLECTION, getDocumentId(year));
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) return null;
    return { id: snapshot.id, ...(snapshot.data() as Omit<AnnualBusinessGoals, 'id'>) };
  },

  async set(goals: AnnualBusinessGoals, userName: string): Promise<void> {
    validateGoals(goals);
    await setDoc(doc(db, COLLECTION, getDocumentId(goals.year)), {
      ...goals,
      updatedAt: Date.now(),
      updatedBy: userName,
    }, { merge: true });
  },
};
