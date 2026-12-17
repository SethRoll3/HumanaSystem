export const isAppointmentWithinTransferWindow = (
  appointmentStart: Date | number,
  deadline: Date | number,
  now: number = Date.now(),
): boolean => {
  const startMs = appointmentStart instanceof Date ? appointmentStart.getTime() : Number(appointmentStart);
  const deadlineMs = deadline instanceof Date ? deadline.getTime() : Number(deadline);
  return Number.isFinite(startMs) && Number.isFinite(deadlineMs) && now <= deadlineMs && startMs <= deadlineMs;
};

export const selectPendingImmediateTransfer = <T extends {
  transferFollowUpAppointmentId?: string;
  immediateTransferDeadline?: number;
  immediateTransferAt?: number;
}>(transfers: T[], now: number = Date.now()): T | null => transfers
  .filter(item => !item.transferFollowUpAppointmentId
    && Number.isFinite(Number(item.immediateTransferDeadline))
    && Number(item.immediateTransferDeadline) >= now)
  .sort((a, b) => Number(b.immediateTransferAt || 0) - Number(a.immediateTransferAt || 0))[0] || null;

const normalizeSpecialty = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('es');

export const hasRequiredTransferSpecialty = (doctorSpecialties: string[], requiredSpecialty: string): boolean =>
  Boolean(requiredSpecialty.trim()) && doctorSpecialties.some(specialty => normalizeSpecialty(specialty) === normalizeSpecialty(requiredSpecialty));
