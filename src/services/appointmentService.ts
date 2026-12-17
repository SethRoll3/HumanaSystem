import { 
  collection, 
  addDoc, 
  updateDoc, 
  doc, 
  getDocs, 
  query, 
  where, 
  Timestamp,
  serverTimestamp,
  orderBy,
  limit,
  startAfter,
  arrayUnion,
  getDoc,
  onSnapshot,
  DocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Appointment, AppointmentStatus } from '../types';
import { doctorScheduleService } from './doctorScheduleService';
import { notifyAppointmentCreated, notifyAppointmentNoShow } from './notificationService';
import { logAuditAction } from './auditService';
import { selectPendingImmediateTransfer } from '../utils/immediateTransfer';
import { shouldRouteToNurse } from '../utils/nurseVitalsPolicy';

const COLLECTION_NAME = 'appointments';

const toDate = (value: any): Date => {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  if (typeof value === 'number') return new Date(value);
  if (value?.seconds) return new Timestamp(value.seconds, value.nanoseconds || 0).toDate();
  return new Date(value);
};

const functions = getFunctions(undefined, 'us-central1');

export const appointmentService = {
  async findPendingImmediateTransfer(patientId: string): Promise<Appointment | null> {
    const snapshot = await getDocs(query(
      collection(db, COLLECTION_NAME),
      where('patientId', '==', patientId),
      where('immediateTransfer', '==', true),
      limit(50),
    ));
    return selectPendingImmediateTransfer(snapshot.docs
      .map(item => ({ id: item.id, ...(item.data() as any) } as Appointment)));
  },

  async getTransferAuthorizationAdmins(): Promise<Array<{ uid: string; name: string }>> {
    const callable = httpsCallable(functions, 'listTransferAuthorizationAdmins');
    const result = await callable({});
    return (result.data as { admins: Array<{ uid: string; name: string }> }).admins || [];
  },

  // 1. Crear una nueva cita (Estado inicial: scheduled)
  async createAppointment(data: Omit<Appointment, 'id' | 'status' | 'createdAt'>, userEmail?: string) {
    const dateObj = data.date instanceof Timestamp ? data.date.toDate() : new Date(data.date);
    dateObj.setSeconds(0, 0);
    const baseDuration = data.consultationType === 'Nueva' ? 60 : 30;
    const durationMinutes = Number.isFinite(data.duration as number)
      ? Number(data.duration)
      : baseDuration;
    const endDateObj = data.endDate ? toDate(data.endDate) : new Date(dateObj.getTime() + durationMinutes * 60000);
    endDateObj.setSeconds(0, 0);

    const startOfDay = new Date(dateObj);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(dateObj);
    endOfDay.setHours(23, 59, 59, 999);

    // Cita fuera de horario: se omite la validación de horario del doctor.
    // La confirmación ya se hizo en el modal antes de llegar aquí.
    if (!data.outOfSchedule) {
      const validation = await doctorScheduleService.validateAppointmentForDoctor(data.doctorId, dateObj);
      if (!validation.ok) {
        throw new Error(validation.message || 'El doctor no tiene horario disponible para esta fecha.');
      }
    }

    const createCallable = httpsCallable(functions, 'createAppointmentAtomic');
    const result = await createCallable({ ...data, date: dateObj.toISOString(), endDate: endDateObj.toISOString() });
    const appointmentId = (result.data as { id: string }).id;

    // AUDIT LOG
    if (userEmail) {
      await logAuditAction(
        userEmail,
        "Crear Cita",
        `Cita creada para paciente ${data.patientName} con Dr. ${data.doctorName} el ${dateObj.toLocaleString()}`
      );
    }

    // NOTIFICAR CREACIÓN (Doctor + Admins)
    try {
      const dateStr = dateObj.toLocaleString('es-GT', { dateStyle: 'long', timeStyle: 'short' });
      await notifyAppointmentCreated(data.patientName, data.doctorName, data.doctorId, dateStr);
    } catch (error) {
      console.error("Error sending notification:", error);
    }

    // ASISTENTE: asignación automática si la cita es de especialidad objetivo
    try {
      const { patientService } = await import('./patientService');
      await patientService.autoAssignAsistente(data.patientId, data.reasonForConsultation);
    } catch (error) {
      console.error("Error auto-assigning asistente:", error);
    }

    return appointmentId;
  },

  // 2. Suscripción en tiempo real a citas por rango de fechas (para el Calendario)
  subscribeToAppointmentsByRange(startDate: Date, endDate: Date, onUpdate: (appointments: Appointment[]) => void) {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('date', '>=', Timestamp.fromDate(startDate)),
      where('date', '<=', Timestamp.fromDate(endDate))
    );
    
    // onSnapshot returns an unsubscribe function
    return onSnapshot(q, (snapshot) => {
      const appointments = snapshot.docs.map(doc => ({
        id: doc.id,
        ...(doc.data() as any)
      } as Appointment));
      onUpdate(appointments);
    });
  },

  // 2b. (DEPRECATED for Calendar, keep for other uses) Obtener citas por rango de fechas (One-time fetch)
  async getAppointmentsByRange(startDate: Date, endDate: Date) {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('date', '>=', Timestamp.fromDate(startDate)),
      where('date', '<=', Timestamp.fromDate(endDate))
    );
    
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as any)
    } as Appointment));
  },

  // 3. Obtener citas del día
  async getAppointmentsForToday(doctorId?: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    let q;

    if (doctorId) {
        q = query(
          collection(db, COLLECTION_NAME),
          where('doctorId', '==', doctorId),
          where('date', '>=', Timestamp.fromDate(startOfDay)),
          where('date', '<=', Timestamp.fromDate(endOfDay)),
          orderBy('date', 'asc')
        );
    } else {
        q = query(
          collection(db, COLLECTION_NAME),
          where('date', '>=', Timestamp.fromDate(startOfDay)),
          where('date', '<=', Timestamp.fromDate(endOfDay)),
          orderBy('date', 'asc')
        );
    }

    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as any)
    } as Appointment));
  },

  async getAppointmentsForResidentList() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const q = query(
      collection(db, COLLECTION_NAME),
      where('date', '>=', Timestamp.fromDate(startOfDay)),
      orderBy('date', 'asc')
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as any)
    } as Appointment));
  },

  async resolveAndFixPatientName(appointmentId: string, patientId: string) {
    try {
      const patientRef = doc(db, 'patients', patientId);
      const patientSnap = await getDoc(patientRef);
      
      let fullName = '';
      if (patientSnap.exists()) {
        fullName = patientSnap.data().fullName;
      } else {
        // Fallback search
        const q = query(collection(db, 'patients'), where('id', '==', patientId));
        const qs = await getDocs(q);
        if (!qs.empty) {
          fullName = qs.docs[0].data().fullName;
        }
      }

      if (fullName) {
        await updateDoc(doc(db, COLLECTION_NAME, appointmentId), {
          patientName: fullName
        });
        return fullName;
      }
    } catch (e) {
      console.error("Error resolving and fixing patient name:", e);
    }
    return null;
  },

  async getAppointmentsPaginated(params: {
    doctorId?: string;
    startDate: Date;
    endDate?: Date;
    limitCount: number;
    lastDoc?: DocumentSnapshot | null;
  }) {
    const { doctorId, startDate, endDate, limitCount, lastDoc } = params;
    const baseConstraints: any[] = [
      where('date', '>=', Timestamp.fromDate(startDate)),
      orderBy('date', 'asc')
    ];
    if (endDate) {
      baseConstraints.splice(1, 0, where('date', '<=', Timestamp.fromDate(endDate)));
    }
    if (doctorId) {
      baseConstraints.unshift(where('doctorId', '==', doctorId));
    }
    if (lastDoc) {
      baseConstraints.push(startAfter(lastDoc));
    }
    baseConstraints.push(limit(limitCount + 1));

    const q = query(collection(db, COLLECTION_NAME), ...baseConstraints);
    const snapshot = await getDocs(q);
    const docs = snapshot.docs;
    const hasMore = docs.length > limitCount;
    const pageDocs = hasMore ? docs.slice(0, limitCount) : docs;
    const nextCursor = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;

    return {
      appointments: pageDocs.map(doc => ({
        id: doc.id,
        ...(doc.data() as any)
      } as Appointment)),
      lastDoc: nextCursor,
      hasMore
    };
  },

  // 4. MÁQUINA DE ESTADOS: Transiciones seguras
  
  // Paso A: Confirmar (NUEVO: Acepta método)
  async confirmByPhone(id: string, receptionistId: string, method?: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      status: 'confirmed_phone',
      confirmedBy: receptionistId,
      confirmedAt: serverTimestamp(),
      confirmationMethod: method || 'Por Teléfono' // Default fallback
    });
  },

  // Paso B: Pagar en caja (Check-in)
  async registerPayment(id: string, cashierId: string, receiptNumber: string, amount: number) {
    const ref = doc(db, COLLECTION_NAME, id);
    const snapshot = await getDoc(ref);
    const data = snapshot.exists() ? (snapshot.data() as Appointment) : undefined;
    const shouldSkipNurse = !shouldRouteToNurse(data?.reasonForConsultation);

    await updateDoc(ref, {
      status: shouldSkipNurse ? 'resident_intake' : 'paid_checked_in',
      paymentReceipt: receiptNumber,
      paymentAmount: amount,
      paidBy: cashierId,
      paidAt: serverTimestamp()
    });
  },

  // Paso B2: Completar evaluación por residente
  async completeResidentIntake(id: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      status: 'resident_intake'
    });
  },

  // Paso C: Iniciar Consulta
  async startConsultation(id: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      status: 'in_progress'
    });
  },

  // Paso D: Finalizar
  async completeAppointment(id: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      status: 'completed'
    });
  },

  /**
   * Marca el INGRESO del paciente al consultorio (lo hace recepción).
   * Inicia el conteo de tiempo de la consulta.
   */
  async markPatientEntered(id: string, userId: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      checkedInAt: Date.now(),
      checkedInBy: userId,
    });
  },

  /**
   * Marca la SALIDA del paciente del consultorio (lo hace recepción).
   * Detiene el conteo de tiempo de la consulta.
   */
  async markPatientExited(id: string, userId: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      checkedOutAt: Date.now(),
      checkedOutBy: userId,
      autoCheckedOut: false,
    });
  },

  /**
   * Detiene el tiempo de la cita cuando el DOCTOR finaliza la consulta.
   * Marca el tiempo como contabilizable automáticamente.
   */
  async stopTimeByDoctor(id: string, userId: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    const now = Date.now();
    await updateDoc(ref, {
      checkedOutAt: now,
      checkedOutBy: userId,
      autoCheckedOut: false,
      timeCounted: true,
      countTimeDecision: 'manual_yes',
      countTimeDecidedBy: userId,
      countTimeDecidedAt: now,
    });
  },

  /**
   * Auto-cierre: si el paciente ingresó pero nadie marcó salida,
   * y pasó 1 hora del fin estimado de la cita, se cierra automáticamente.
   * La hora extra NO se contabiliza (se guarda el fin estimado como checkedOutAt).
   */
  async autoCheckOutExpired(appointments: Array<{ id?: string; checkedInAt?: number; checkedOutAt?: number; date?: any; endDate?: any }>) {
    const now = Date.now();
    const updates: Array<{ id: string; checkedOutAt: number }> = [];

    for (const appt of appointments) {
      if (!appt.id || !appt.checkedInAt || appt.checkedOutAt) continue;

      // Calcular fin estimado de la cita
      const apptStart = appt.date instanceof Date ? appt.date.getTime() : new Date(appt.date || 0).getTime();
      const apptEnd = appt.endDate instanceof Date ? appt.endDate.getTime() : new Date(appt.endDate || 0).getTime();
      const durationMs = apptEnd > apptStart ? apptEnd - apptStart : 30 * 60 * 1000; // default 30 min

      // El auto-cierre es 1 hora después del fin estimado
      const estimatedEnd = appt.checkedInAt + durationMs;
      const autoCloseTime = estimatedEnd + (60 * 60 * 1000); // +1 hora

      if (now >= autoCloseTime) {
        updates.push({ id: appt.id, checkedOutAt: estimatedEnd }); // Solo hasta el fin estimado, sin hora extra
      }
    }

    // Ejecutar updates en batch
    for (const update of updates) {
      const ref = doc(db, COLLECTION_NAME, update.id);
      await updateDoc(ref, {
        checkedOutAt: update.checkedOutAt,
        checkedOutBy: 'sistema',
        autoCheckedOut: true,
        autoCheckedOutAt: Date.now(),
        timeCounted: false, // Por defecto no se contabiliza hasta que admin decida
        countTimeDecision: 'auto',
      });
    }

    return updates.length;
  },

  /**
   * Marca si el tiempo de una cita se contabiliza o no en reportes.
   */
  async setTimeCounted(id: string, counted: boolean, userId: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      timeCounted: counted,
      countTimeDecision: counted ? 'manual_yes' : 'manual_no',
      countTimeDecidedBy: userId,
      countTimeDecidedAt: Date.now(),
    });
  },

  /**
   * Inclusión opcional del tiempo extra como tiempo trabajado.
   * Se decide por cita desde el reporte de Control de Tiempo.
   */
  async setExtraTimeCounted(id: string, counted: boolean, userId: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      extraTimeCounted: counted,
      extraTimeDecidedBy: userId,
      extraTimeDecidedAt: Date.now(),
    });
  },

  /**
   * S1-S3: Transferencia inmediata — devuelve la cita a recepción marcada en rojo
   * para reasignación urgente dentro de las siguientes 24 horas.
   */
  async markImmediateTransfer(id: string, specialty: string) {
    const callable = httpsCallable(functions, 'markImmediateTransfer');
    const result = await callable({ appointmentId: id, specialty });
    return result.data as { deadline: number };
  },

  // Marcar como no se presentó
  async markNoShow(id: string, userEmail?: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    const snapshot = await getDoc(ref);
    
    if (snapshot.exists()) {
        const appt = snapshot.data() as Appointment;
        await updateDoc(ref, {
          status: 'no_show'
        });

        // Audit Log
        if (userEmail) {
            await logAuditAction(
                userEmail,
                "Marcar No Show",
                `Paciente ${appt.patientName} marcado como no presentado (Cita ID: ${id})`
            );
        }

        // Notificaciones
        try {
            const dateVal = appt.date instanceof Timestamp ? appt.date.toDate() : new Date(appt.date);
            const dateStr = dateVal.toLocaleString('es-GT');
            await notifyAppointmentNoShow(appt.patientName, appt.doctorName, appt.doctorId, dateStr);
        } catch (e) {
            console.error("Error sending no-show notification", e);
        }
    }
  },

  // Cancelación
  async cancelAppointment(id: string, reason?: string, userEmail?: string) {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, {
      status: 'cancelled',
      reason: reason 
    });

    // Audit Log
    if (userEmail) {
        await logAuditAction(
            userEmail,
            "Cancelar Cita",
            `Cita ${id} cancelada. Razón: ${reason || 'Sin razón'}`
        );
    }
  },

  async updateAppointment(
    id: string,
    updates: Partial<Appointment>,
    audit?: { editorId: string; editorName?: string; editorEmail?: string }
  ) {
    const payload: any = Object.fromEntries(
      Object.entries(updates).filter(([, value]) => value !== undefined)
    );

    if (updates.date instanceof Date) {
      payload.date = Timestamp.fromDate(updates.date);
    }
    if (updates.endDate instanceof Date) {
      payload.endDate = Timestamp.fromDate(updates.endDate);
    }

    if (updates.date !== undefined || updates.endDate !== undefined || updates.doctorId !== undefined || updates.patientId !== undefined || updates.duration !== undefined) {
      const ref = doc(db, COLLECTION_NAME, id);
      const current = await getDoc(ref);
      if (!current.exists()) throw new Error('La cita ya no existe.');
      const previous = { id, ...current.data() } as Appointment;
      const doctorId = updates.doctorId || previous.doctorId;
      const start = updates.date !== undefined ? toDate(updates.date) : toDate(previous.date);
      const duration = Number(updates.duration || previous.duration || 30);
      const end = updates.endDate !== undefined ? toDate(updates.endDate) : updates.duration !== undefined
        ? new Date(start.getTime() + duration * 60000)
        : previous.endDate ? toDate(previous.endDate) : new Date(start.getTime() + duration * 60000);
      const auditEntry = audit ? { editorId: audit.editorId, editorName: audit.editorName || null, changes: payload, timestamp: Date.now() } : undefined;
      const updateCallable = httpsCallable(functions, 'updateAppointmentAtomic');
      await updateCallable({ id, updates: Object.fromEntries(Object.entries(payload).map(([key, value]) => [key, value instanceof Timestamp ? value.toDate().toISOString() : value])), auditEntry });
      if (audit?.editorEmail) await logAuditAction(audit.editorEmail, 'Editar Cita', `Cita ${id} actualizada. Campos: ${Object.keys(updates).join(', ')}`);
      return;
    }

    const ref = doc(db, COLLECTION_NAME, id);

    if (audit) {
      const auditEntry = {
        editorId: audit.editorId,
        editorName: audit.editorName || null,
        changes: payload,
        timestamp: Date.now()
      };
      await updateDoc(ref, {
        ...payload,
        auditTrail: arrayUnion(auditEntry)
      });

      // GLOBAL AUDIT LOG
      if (audit.editorEmail) {
        await logAuditAction(
            audit.editorEmail,
            "Editar Cita",
            `Cita ${id} actualizada. Campos: ${Object.keys(updates).join(', ')}`
        );
      }
    } else {
      await updateDoc(ref, payload);
    }
  }
};
