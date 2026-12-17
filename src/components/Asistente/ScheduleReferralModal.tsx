import * as React from 'react';
import { useState, useEffect, useMemo } from 'react';
import { X, Calendar, Clock, Stethoscope, CheckCircle } from 'lucide-react';
import { UserProfile, Appointment } from '../../types.ts';
import { doctorScheduleService } from '../../services/doctorScheduleService.ts';
import { appointmentService } from '../../services/appointmentService.ts';
import { toast } from 'sonner';

interface ScheduleReferralModalProps {
  isOpen: boolean;
  specialty: string;
  patient: { id: string; fullName: string };
  currentUser: UserProfile;
  onClose: () => void;
  onScheduled: () => void;
}

interface TimeSlot {
  time: string;
  available: boolean;
}

export const ScheduleReferralModal: React.FC<ScheduleReferralModalProps> = ({
  isOpen,
  specialty,
  patient,
  currentUser,
  onClose,
  onScheduled,
}) => {
  const [doctors, setDoctors] = useState<UserProfile[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<UserProfile | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationType, setConsultationType] = useState<'Nueva' | 'Reconsulta'>('Reconsulta');
  const [loading, setLoading] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [scheduling, setScheduling] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const load = async () => {
      setLoading(true);
      try {
        const { userService } = await import('../../services/userService.ts');
        const allDoctors = await userService.getDoctors();
        const filtered = allDoctors.filter(d => {
          const specs = Array.isArray(d.specialties) ? d.specialties : (d.specialty ? [d.specialty] : []);
          return specs.includes(specialty);
        });
        setDoctors(filtered);
      } catch (e) {
        console.error('Error loading doctors:', e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [isOpen, specialty]);

  useEffect(() => {
    if (!selectedDoctor || !selectedDate) {
      setAvailableSlots([]);
      setSelectedSlot('');
      return;
    }
    const loadSlots = async () => {
      setLoadingSlots(true);
      try {
        const [year, month, day] = selectedDate.split('-').map(Number);
        const dateObj = new Date(year, month - 1, day);
        const schedules = await doctorScheduleService.getSchedulesByDoctorAndDate(selectedDoctor.uid, dateObj);

        if (schedules.length === 0 || schedules[0].mode !== 'available' || !schedules[0].startTime || !schedules[0].endTime) {
          setAvailableSlots([]);
          setSelectedSlot('');
          return;
        }

        const schedule = schedules[0];
        const durationMinutes = consultationType === 'Nueva' ? 60 : 30;
        const [startH, startM] = schedule.startTime.split(':').map(Number);
        const [endH, endM] = schedule.endTime.split(':').map(Number);
        const startMinutes = startH * 60 + startM;
        const endMinutes = endH * 60 + endM;

        const slots: string[] = [];
        let current = startMinutes;
        while (current + durationMinutes <= endMinutes) {
          const h = Math.floor(current / 60);
          const m = current % 60;
          slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
          current += durationMinutes;
        }

        setAvailableSlots(slots);
        setSelectedSlot('');
      } catch (e) {
        console.error('Error loading slots:', e);
        setAvailableSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    };
    loadSlots();
  }, [selectedDoctor, selectedDate, consultationType]);

  const handleSchedule = async () => {
    if (!selectedDoctor || !selectedDate || !selectedSlot) {
      toast.error('Seleccione doctor, fecha y hora');
      return;
    }
    setScheduling(true);
    try {
      const [year, month, day] = selectedDate.split('-').map(Number);
      const [hours, minutes] = selectedSlot.split(':').map(Number);
      const startDateTime = new Date(year, month - 1, day, hours, minutes, 0, 0);
      const durationMinutes = consultationType === 'Nueva' ? 60 : 30;
      const endDateTime = new Date(startDateTime.getTime() + durationMinutes * 60000);

      await appointmentService.createAppointment({
        patientId: patient.id,
        patientName: patient.fullName,
        doctorId: selectedDoctor.uid,
        doctorName: selectedDoctor.name,
        consultationType,
        goToNurse: false,
        date: startDateTime,
        endDate: endDateTime,
        reason: `Referencia a ${specialty}`,
        reasonForConsultation: specialty,
        modality: 'Presencial',
        isIGSS: false,
        duration: durationMinutes,
        outOfSchedule: false,
        confirmationMethod: 'Por WhatsApp',
        createdBy: currentUser.uid,
      });

      toast.success('Cita agendada correctamente');
      onScheduled();
      onClose();
    } catch (e: any) {
      console.error('Error scheduling:', e);
      toast.error(e.message || 'Error al agendar cita');
    } finally {
      setScheduling(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div className="bg-green-50 px-6 py-4 border-b border-green-100 flex justify-between items-center rounded-t-2xl">
          <h3 className="font-bold text-green-900 text-lg flex items-center gap-2">
            <Calendar className="w-5 h-5" /> Agendar Cita — {specialty}
          </h3>
          <button onClick={onClose} className="p-2 bg-white rounded-full text-green-800/60 hover:text-red-500 hover:bg-red-50 transition border border-green-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar space-y-4">
          <div>
            <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Tipo de consulta</label>
            <div className="flex gap-2">
              {(['Reconsulta', 'Nueva'] as const).map(t => (
                <button
                  key={t}
                  onClick={() => setConsultationType(t)}
                  className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${consultationType === t ? 'bg-green-100 border-green-300 text-green-700' : 'bg-white border-slate-200 text-slate-600 hover:border-green-300'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Doctor</label>
            {loading ? (
              <p className="text-xs text-slate-400 animate-pulse">Cargando doctores...</p>
            ) : doctors.length === 0 ? (
              <p className="text-xs text-slate-500 italic">No hay doctores disponibles para {specialty}</p>
            ) : (
              <div className="space-y-2">
                {doctors.map(doc => (
                  <button
                    key={doc.uid}
                    onClick={() => setSelectedDoctor(doc)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 transition-all text-left ${selectedDoctor?.uid === doc.uid ? 'border-green-500 bg-green-50' : 'border-slate-200 hover:border-green-300'}`}
                  >
                    <Stethoscope className="w-4 h-4 text-green-600" />
                    <div>
                      <p className="text-sm font-bold text-slate-800">Dr. {doc.name}</p>
                      <p className="text-[10px] text-slate-500 uppercase">{Array.isArray(doc.specialties) ? doc.specialties.join(', ') : doc.specialty || ''}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {selectedDoctor && (
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Fecha</label>
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                min={new Date().toISOString().split('T')[0]}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
              />
            </div>
          )}

          {selectedDoctor && selectedDate && (
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Hora disponible</label>
              {loadingSlots ? (
                <p className="text-xs text-slate-400 animate-pulse">Buscando horarios...</p>
              ) : availableSlots.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No hay horarios disponibles para esta fecha</p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {availableSlots.map(slot => (
                    <button
                      key={slot}
                      onClick={() => setSelectedSlot(slot)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${selectedSlot === slot ? 'bg-green-600 text-white border-green-600' : 'bg-white border-slate-200 text-slate-700 hover:border-green-300'}`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm font-bold rounded-xl text-slate-500 hover:bg-slate-100 transition-colors">
            Cancelar
          </button>
          <button
            onClick={handleSchedule}
            disabled={!selectedDoctor || !selectedDate || !selectedSlot || scheduling}
            className="px-6 py-2 text-sm font-bold rounded-xl bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {scheduling ? 'Agendando...' : 'Agendar Cita'}
          </button>
        </div>
      </div>
    </div>
  );
};