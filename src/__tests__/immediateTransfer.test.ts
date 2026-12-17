import { describe, expect, it } from 'vitest';
import { hasRequiredTransferSpecialty, isAppointmentWithinTransferWindow, selectPendingImmediateTransfer } from '../utils/immediateTransfer';

describe('isAppointmentWithinTransferWindow', () => {
  const deadline = 2_000_000;

  it('allows an appointment that starts before the 24-hour deadline while the window is open', () => {
    expect(isAppointmentWithinTransferWindow(deadline - 1, deadline, deadline - 100)).toBe(true);
  });

  it('rejects an appointment scheduled after the 24-hour deadline', () => {
    expect(isAppointmentWithinTransferWindow(deadline + 1, deadline, deadline - 100)).toBe(false);
  });

  it('rejects a free appointment when the transfer window has expired', () => {
    expect(isAppointmentWithinTransferWindow(deadline - 1, deadline, deadline + 1)).toBe(false);
  });

  it('automatically selects the newest eligible transfer for the patient', () => {
    const selected = selectPendingImmediateTransfer([
      { id: 'expired', immediateTransferDeadline: deadline - 101, immediateTransferAt: deadline - 1000 },
      { id: 'already-linked', immediateTransferDeadline: deadline, immediateTransferAt: deadline - 500, transferFollowUpAppointmentId: 'new-appointment' },
      { id: 'old', immediateTransferDeadline: deadline, immediateTransferAt: deadline - 400 },
      { id: 'new', immediateTransferDeadline: deadline, immediateTransferAt: deadline - 200 },
    ], deadline - 100);
    expect(selected?.id).toBe('new');
  });

  it('matches the requested specialty without accent or case differences', () => {
    expect(hasRequiredTransferSpecialty(['Neurología Pediátrica'], 'neurologia pediatrica')).toBe(true);
    expect(hasRequiredTransferSpecialty(['Neurología General'], 'Neurología Pediátrica')).toBe(false);
  });
});
