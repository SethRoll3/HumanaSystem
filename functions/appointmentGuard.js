const toDate = value => {
  if (value instanceof Date) return value;
  if (typeof value?.toDate === 'function') return value.toDate();
  if (typeof value === 'number') return new Date(value);
  if (typeof value?.seconds === 'number') return new Date(value.seconds * 1000 + (value.nanoseconds || 0) / 1_000_000);
  return new Date(value);
};

const getAppointmentSlotLockId = (doctorId, date) => {
  const d = toDate(date);
  return `${encodeURIComponent(doctorId)}_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const findAppointmentOverlap = (appointments, candidate, excludedId) => appointments.find(appointment => {
  if (appointment.id === excludedId || appointment.status === 'cancelled') return false;
  const start = toDate(appointment.date);
  const end = appointment.endDate ? toDate(appointment.endDate) : new Date(start.getTime() + 30 * 60_000);
  return candidate.date < end && candidate.endDate > start;
});

module.exports = { findAppointmentOverlap, getAppointmentSlotLockId };
