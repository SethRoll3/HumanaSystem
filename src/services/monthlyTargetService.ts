import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { MonthlyTarget } from '../types';

const COLLECTION = 'system_settings';

/**
 * Meta mensual de recetas (%), configurable desde el Panel Administrativo.
 * Se guarda en `system_settings/monthly_target_{YYYY-MM}`.
 */
export const monthlyTargetService = {
  /**
   * Obtiene la meta para un año-mes dado (formato YYYY-MM).
   * Retorna null si no hay meta configurada.
   */
  async get(yearMonth: string): Promise<MonthlyTarget | null> {
    try {
      const ref = doc(db, COLLECTION, `monthly_target_${yearMonth}`);
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      return { id: snap.id, ...(snap.data() as any) } as MonthlyTarget;
    } catch (e) {
      console.error('Error getting monthly target:', e);
      return null;
    }
  },

  /**
   * Crea o actualiza la meta de un año-mes.
   */
  async set(yearMonth: string, targetPercent: number, userName: string): Promise<void> {
    const ref = doc(db, COLLECTION, `monthly_target_${yearMonth}`);
    await setDoc(ref, {
      yearMonth,
      targetPercent,
      updatedAt: Date.now(),
      updatedBy: userName,
    }, { merge: true });
  },

  /**
   * Obtiene la meta del mes actual (fecha de Guatemala).
   */
  async getCurrent(): Promise<MonthlyTarget | null> {
    const ym = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }).substring(0, 7);
    return this.get(ym);
  },

  /**
   * Obtiene las metas de un rango de meses (YYYY-MM inclusive).
   * Retorna un mapa { 'YYYY-MM': MonthlyTarget } para los meses que tengan meta.
   */
  async getRange(startYM: string, endYM: string): Promise<Map<string, MonthlyTarget>> {
    const result = new Map<string, MonthlyTarget>();
    try {
      // Recorrer mes a mes (evita índices compuestos y consultas complejas)
      const [sy, sm] = startYM.split('-').map(Number);
      const [ey, em] = endYM.split('-').map(Number);
      let y = sy, m = sm;
      const maxIterations = 60; // seguridad: no más de 5 años
      let iter = 0;
      while ((y < ey || (y === ey && m <= em)) && iter < maxIterations) {
        const ym = `${y}-${String(m).padStart(2, '0')}`;
        const t = await this.get(ym);
        if (t) result.set(ym, t);
        m++;
        if (m > 12) { m = 1; y++; }
        iter++;
      }
    } catch (e) {
      console.error('Error getting monthly target range:', e);
    }
    return result;
  },
};
