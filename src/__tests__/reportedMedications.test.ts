import { describe, expect, it } from 'vitest';
import { getCurrentReportedMedications, getReportedMedications } from '../utils/reportedMedications';

describe('medicamentos referidos por el paciente', () => {
  it('conserva el texto previo cuando todavía no existe una lista estructurada', () => {
    const items = getCurrentReportedMedications({ currentMedications: 'Levetiracetam 500 mg cada 12 horas' });
    expect(items).toHaveLength(1);
    expect(items[0].name).toContain('Levetiracetam');
  });

  it('excluye los tratamientos finalizados aun si existe texto anterior', () => {
    const items = getCurrentReportedMedications({
      currentMedications: 'Texto anterior',
      reportedMedications: [
        { id: 'a', name: 'Actual', dose: '500 mg', frequency: 'cada 12 horas', status: 'current', updatedAt: 1, updatedBy: 'Residente' },
        { id: 'b', name: 'Ya tomado', dose: '1 tableta', frequency: 'cada día', status: 'completed', updatedAt: 1, updatedBy: 'Residente' },
      ],
    });
    expect(items.map(item => item.name)).toEqual(['Actual']);
  });

  it('una lista estructurada vacía indica que no hay medicamentos actuales', () => {
    expect(getReportedMedications({ currentMedications: 'Texto anterior', reportedMedications: [] })).toEqual([]);
  });
});
