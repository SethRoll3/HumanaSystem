import { describe, expect, it } from 'vitest';
import { createEegOrder, createResonanceOrder, reconcileProfileOrders } from '../utils/specialExamOrders';

describe('órdenes especiales de exámenes', () => {
  it('conserva múltiples órdenes manuales al cambiar los perfiles', () => {
    const first = createEegOrder('Super EEG');
    const second = createEegOrder('Super EEG');
    const next = reconcileProfileOrders([first, second], [], name => createEegOrder(name, 'profile'));
    expect(next).toEqual([first, second]);
    expect(first.id).not.toBe(second.id);
  });

  it('agrega una orden de perfil sin duplicar una orden manual del mismo examen', () => {
    const manual = createResonanceOrder('Resonancia Magnética');
    const next = reconcileProfileOrders([manual], ['Resonancia Magnética'], name => createResonanceOrder(name, 'profile'));
    expect(next).toEqual([manual]);
  });

  it('retira solo la orden automática cuando se deselecciona el perfil', () => {
    const manual = createResonanceOrder('Resonancia Cerebral');
    const automatic = createResonanceOrder('Resonancia Magnética', 'profile');
    const next = reconcileProfileOrders([manual, automatic], [], name => createResonanceOrder(name, 'profile'));
    expect(next).toEqual([manual]);
  });
});
