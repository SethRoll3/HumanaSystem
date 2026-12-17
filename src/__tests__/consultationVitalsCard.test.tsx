import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreState = vi.hoisted(() => ({
  reviewed: [] as string[],
  onSnapshot: null as null | ((snapshot: { data: () => { reviewedVitals: string[] } }) => void),
  updateDoc: vi.fn(async () => undefined),
}));

vi.mock('../firebase/config.ts', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  arrayUnion: (value: string) => value,
  doc: (...args: unknown[]) => args,
  onSnapshot: (_ref: unknown, callback: typeof firestoreState.onSnapshot) => {
    firestoreState.onSnapshot = callback;
    callback?.({ data: () => ({ reviewedVitals: [...firestoreState.reviewed] }) });
    return () => undefined;
  },
  updateDoc: firestoreState.updateDoc,
}));

import { ConsultationVitalsCard } from '../components/Wizard/ConsultationVitalsCard';

describe('ConsultationVitalsCard', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    firestoreState.reviewed = [];
    firestoreState.onSnapshot = null;
    firestoreState.updateDoc.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('keeps recorded values visible and removes each review control after confirmation', async () => {
    await act(async () => {
      root.render(
        <ConsultationVitalsCard
          consultationId="consultation-test"
          specialty="Epilepsia"
          enabled={true}
          appointment={{ nurseVitals: { values: { peso: '110', p_a: '120/80', fr: '18', fc: '72', sat: '98', temp: '36.5' } } } as any}
        />
      );
    });

    await act(async () => { (container.querySelector('button[aria-expanded]') as HTMLButtonElement).click(); });
    expect(container.textContent).toContain('110 Lbs.');
    expect(container.querySelector('[aria-label="Confirmar revisión de Peso"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Confirmar revisión de Presión arterial"]')).not.toBeNull();

    await act(async () => {
      firestoreState.reviewed = ['peso'];
      firestoreState.onSnapshot?.({ data: () => ({ reviewedVitals: [...firestoreState.reviewed] }) });
    });

    expect(container.textContent).toContain('110 Lbs.');
    expect(container.querySelector('[aria-label="Confirmar revisión de Peso"]')).toBeNull();
    expect(container.querySelector('[aria-label="Confirmar revisión de Presión arterial"]')).not.toBeNull();
  });

  it('keeps the vital-sign alert locked while nursing is disabled', async () => {
    await act(async () => {
      root.render(<ConsultationVitalsCard consultationId="consultation-test" specialty="Epilepsia" enabled={false} appointment={null} />);
    });
    expect((container.querySelector('button[aria-expanded]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain('temporalmente desactivada');
  });
});
