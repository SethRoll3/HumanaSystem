import { describe, expect, it } from 'vitest';
import { findAppointmentOverlap, getAppointmentSlotLockId } from '../../functions/appointmentGuard.js';

const start = new Date('2026-10-24T16:00:00.000Z');
const appointment = (overrides: Record<string, unknown> = {}) => ({
  id: 'existing',
  patientId: 'patient-1',
  status: 'scheduled',
  date: start,
  endDate: new Date(start.getTime() + 60 * 60_000),
  ...overrides,
});

describe('atomic appointment overlap guard', () => {
  it('detects overlapping bookings for the same or another patient', () => {
    expect(findAppointmentOverlap([appointment()], {
      patientId: 'patient-1',
      date: new Date(start.getTime() + 15 * 60_000),
      endDate: new Date(start.getTime() + 45 * 60_000),
    })).toMatchObject({ id: 'existing', patientId: 'patient-1' });

    expect(findAppointmentOverlap([appointment({ patientId: 'patient-2' })], {
      patientId: 'patient-1',
      date: start,
      endDate: new Date(start.getTime() + 30 * 60_000),
    })).toMatchObject({ id: 'existing', patientId: 'patient-2' });
  });

  it('allows adjacent appointments and ignores cancelled or explicitly excluded records', () => {
    const adjacent = new Date(start.getTime() + 60 * 60_000);
    expect(findAppointmentOverlap([appointment()], {
      patientId: 'patient-1', date: adjacent, endDate: new Date(adjacent.getTime() + 30 * 60_000),
    })).toBeUndefined();
    expect(findAppointmentOverlap([appointment({ status: 'cancelled' })], {
      patientId: 'patient-1', date: start, endDate: new Date(start.getTime() + 30 * 60_000),
    })).toBeUndefined();
    expect(findAppointmentOverlap([appointment()], {
      patientId: 'patient-1', date: start, endDate: new Date(start.getTime() + 30 * 60_000),
    }, 'existing')).toBeUndefined();
  });

  it('uses a 30-minute fallback for legacy appointments without an end time', () => {
    expect(findAppointmentOverlap([appointment({ endDate: undefined })], {
      patientId: 'patient-1', date: new Date(start.getTime() + 15 * 60_000),
      endDate: new Date(start.getTime() + 45 * 60_000),
    })).toBeDefined();
    expect(findAppointmentOverlap([appointment({ endDate: undefined })], {
      patientId: 'patient-1', date: new Date(start.getTime() + 30 * 60_000),
      endDate: new Date(start.getTime() + 60 * 60_000),
    })).toBeUndefined();
  });

  it('assigns concurrent reservations for a doctor and calendar day to the same transaction lock', () => {
    expect(getAppointmentSlotLockId('doctor/1', start)).toBe(getAppointmentSlotLockId('doctor/1', new Date('2026-10-24T22:00:00.000Z')));
    expect(getAppointmentSlotLockId('doctor/1', start)).not.toBe(getAppointmentSlotLockId('doctor/2', start));
    expect(getAppointmentSlotLockId('doctor/1', start)).not.toBe(getAppointmentSlotLockId('doctor/1', new Date('2026-10-25T12:00:00.000Z')));
  });
});
