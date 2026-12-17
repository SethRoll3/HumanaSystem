const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { findAppointmentOverlap, getAppointmentSlotLockId } = require('./appointmentGuard');

if (!admin.apps.length) {
  admin.initializeApp();
}

exports.updateUserAuth = functions.https.onCall(async (data, context) => {
  try {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'Autenticación requerida.');
    }
    const callerDoc = await admin.firestore().doc(`users/${context.auth.uid}`).get();
    const callerRole = callerDoc.exists ? callerDoc.data().role : null;
    if (callerRole !== 'admin') {
      throw new functions.https.HttpsError('permission-denied', 'Permisos insuficientes.');
    }
    const uid = data && typeof data.uid === 'string' ? data.uid.trim() : '';
    if (!uid) {
      throw new functions.https.HttpsError('invalid-argument', 'UID inválido.');
    }
    const updates = {};
    if (data.email && typeof data.email === 'string') {
      updates.email = data.email.trim();
    }
    if (data.password && typeof data.password === 'string') {
      if (data.password.trim().length < 6) {
        throw new functions.https.HttpsError('invalid-argument', 'Contraseña inválida.');
      }
      updates.password = data.password;
    }
    if (!Object.keys(updates).length) {
      return { ok: true };
    }
    await admin.auth().updateUser(uid, updates);
    return { ok: true };
  } catch (error) {
    console.error("Error in updateUserAuth:", error);
    // Return explicit error so it doesn't crash the container (which causes CORS)
    if (error instanceof functions.https.HttpsError) {
        throw error;
    }
    throw new functions.https.HttpsError('internal', error.message || 'Error interno del servidor');
  }
});

function overlapError(appointments, candidate, excludedId) {
  const conflict = findAppointmentOverlap(appointments, candidate, excludedId);
  if (!conflict) return;
  throw new functions.https.HttpsError('already-exists', conflict.patientId === candidate.patientId
    ? 'El paciente ya tiene una cita con este médico en ese horario.'
    : 'El médico ya tiene una cita asignada en ese horario.');
}
async function requireStaff(context) {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Autenticación requerida.');
  const user = await admin.firestore().doc(`users/${context.auth.uid}`).get();
  if (!user.exists || user.data().isActive !== true) throw new functions.https.HttpsError('permission-denied', 'Personal activo requerido.');
  return user.data();
}
async function migrateLegacyAdminAuthorizationCodes() {
  const db = admin.firestore();
  const admins = await db.collection('users').where('role', '==', 'admin').get();
  let migrated = 0;
  await Promise.all(admins.docs.map(async adminDoc => {
    const userRef = adminDoc.ref;
    const codeRef = db.collection('admin_authorization_codes').doc(adminDoc.id);
    const didMigrate = await db.runTransaction(async tx => {
      const [userSnap, codeSnap] = await Promise.all([tx.get(userRef), tx.get(codeRef)]);
      if (!userSnap.exists || userSnap.data().role !== 'admin') return false;
      const userData = userSnap.data();
      const legacyCode = typeof userData.authorizationCode === 'string' ? userData.authorizationCode.trim() : '';
      if (legacyCode && !codeSnap.exists) {
        tx.set(codeRef, { code: legacyCode, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      }
      if (Object.prototype.hasOwnProperty.call(userData, 'authorizationCode')) {
        tx.update(userRef, { authorizationCode: admin.firestore.FieldValue.delete() });
        return true;
      }
      return false;
    });
    if (didMigrate) migrated++;
  }));
  return migrated;
}
exports.migrateLegacyAdminAuthorizationCodes = functions.https.onCall(async (_data, context) => {
  await requireStaff(context);
  return { migrated: await migrateLegacyAdminAuthorizationCodes() };
});
exports.getMyTransferAuthorizationCode = functions.https.onCall(async (_data, context) => {
  const user = await requireStaff(context);
  if (user.role !== 'admin') throw new functions.https.HttpsError('permission-denied', 'Solo administración puede consultar su código.');
  await migrateLegacyAdminAuthorizationCodes();
  const code = await admin.firestore().collection('admin_authorization_codes').doc(context.auth.uid).get();
  return { code: code.exists ? code.data().code || '' : '' };
});
exports.setMyTransferAuthorizationCode = functions.https.onCall(async (data, context) => {
  const user = await requireStaff(context);
  if (user.role !== 'admin') throw new functions.https.HttpsError('permission-denied', 'Solo administración puede configurar su código.');
  const value = typeof data.code === 'string' ? data.code.trim() : '';
  if (value.length > 128) throw new functions.https.HttpsError('invalid-argument', 'El código no puede superar 128 caracteres.');
  const db = admin.firestore();
  const codeRef = db.collection('admin_authorization_codes').doc(context.auth.uid);
  if (value) {
    await codeRef.set({ code: value, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  } else {
    await codeRef.delete();
  }
  await db.collection('users').doc(context.auth.uid).update({ authorizationCode: admin.firestore.FieldValue.delete() });
  return { ok: true };
});
exports.listTransferAuthorizationAdmins = functions.https.onCall(async (_data, context) => {
  await requireStaff(context);
  await migrateLegacyAdminAuthorizationCodes();
  const snapshot = await admin.firestore().collection('users').where('role', '==', 'admin').get();
  const codes = await Promise.all(snapshot.docs.map(doc => admin.firestore().collection('admin_authorization_codes').doc(doc.id).get()));
  return {
    admins: snapshot.docs
      .filter((doc, index) => doc.data().isActive === true && codes[index].exists && typeof codes[index].data().code === 'string' && codes[index].data().code.trim())
      .map(doc => ({ uid: doc.id, name: doc.data().name || 'Administrador' })),
  };
});
exports.markImmediateTransfer = functions.https.onCall(async (data, context) => {
  const user = await requireStaff(context);
  if (!['doctor', 'licenciado'].includes(user.role)) {
    throw new functions.https.HttpsError('permission-denied', 'Solo el médico responsable puede solicitar una transferencia inmediata.');
  }
  const appointmentId = typeof data.appointmentId === 'string' ? data.appointmentId.trim() : '';
  const specialty = typeof data.specialty === 'string' ? data.specialty.trim() : '';
  if (!appointmentId || !specialty || specialty.length > 120) {
    throw new functions.https.HttpsError('invalid-argument', 'Seleccione la especialidad de destino.');
  }

  const db = admin.firestore();
  const appointmentRef = db.collection('appointments').doc(appointmentId);
  const notificationRef = db.collection('notifications').doc();
  const now = Date.now();
  const deadline = now + 24 * 60 * 60 * 1000;
  const doctorName = user.name || user.displayName || 'Médico';
  await db.runTransaction(async tx => {
    const appointmentSnap = await tx.get(appointmentRef);
    if (!appointmentSnap.exists) throw new functions.https.HttpsError('not-found', 'No se encontró la cita que se va a transferir.');
    const appointment = appointmentSnap.data();
    if (appointment.doctorId !== context.auth.uid) {
      throw new functions.https.HttpsError('permission-denied', 'Solo el médico asignado puede transferir esta cita.');
    }
    if (!['in_progress', 'paid_checked_in', 'resident_intake'].includes(appointment.status)) {
      throw new functions.https.HttpsError('failed-precondition', 'La transferencia solo puede solicitarse durante una consulta activa.');
    }
    if (appointment.immediateTransfer) throw new functions.https.HttpsError('already-exists', 'Esta consulta ya tiene una transferencia inmediata.');

    tx.update(appointmentRef, {
      immediateTransfer: true,
      immediateTransferAt: now,
      immediateTransferBy: doctorName,
      immediateTransferSpecialty: specialty,
      immediateTransferDeadline: deadline,
      transferFreeConsultation: false,
    });
    tx.create(notificationRef, {
      title: 'Transferencia inmediata de paciente',
      message: `${appointment.patientName || 'Paciente'} requiere asignación urgente a ${specialty} antes del ${new Date(deadline).toLocaleString('es-GT', { timeZone: 'America/Guatemala' })}. La consulta original continúa abierta. Transferida por Dr. ${doctorName}.`,
      type: 'alert',
      targetRole: 'receptionist',
      targetUserId: null,
      read: false,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { deadline };
});
exports.authorizeTransferConsultation = functions.https.onCall(async (data, context) => {
  await requireStaff(context);
  throw new functions.https.HttpsError(
    'failed-precondition',
    'La consulta gratis se autoriza al crear la nueva cita de transferencia desde recepción.'
  );
});
exports.createAppointmentAtomic = functions.https.onCall(async (data, context) => {
  const actingUser = await requireStaff(context);
  const db = admin.firestore();
  const date = new Date(data.date);
  const endDate = new Date(data.endDate);
  if (!data.doctorId || !data.patientId || !Number.isFinite(date.getTime()) || !Number.isFinite(endDate.getTime()) || endDate <= date) {
    throw new functions.https.HttpsError('invalid-argument', 'Datos de cita inválidos.');
  }
  const start = new Date(date); start.setHours(0, 0, 0, 0);
  const end = new Date(date); end.setHours(23, 59, 59, 999);
  const q = db.collection('appointments').where('doctorId', '==', data.doctorId).where('date', '>=', start).where('date', '<=', end);
  const ref = db.collection('appointments').doc();
  const lock = db.collection('appointment_slot_locks').doc(getAppointmentSlotLockId(data.doctorId, date));
  const transferOriginId = typeof data.transferOriginAppointmentId === 'string' ? data.transferOriginAppointmentId : '';
  if ((!transferOriginId && (data.transferAdminUid || data.transferAuthorizationCode)) || (transferOriginId && (!data.transferAdminUid || !data.transferAuthorizationCode))) {
    throw new functions.https.HttpsError('invalid-argument', 'La autorización de transferencia está incompleta.');
  }
  if (transferOriginId) await migrateLegacyAdminAuthorizationCodes();
  if (transferOriginId && !['admin', 'receptionist'].includes(actingUser.role)) {
    throw new functions.https.HttpsError('permission-denied', 'Solo recepción o administración puede crear la nueva cita de transferencia.');
  }
  await db.runTransaction(async tx => {
    await tx.get(lock);
    const snap = await tx.get(q);
    overlapError(snap.docs.map(d => ({ id: d.id, ...d.data() })), { patientId: data.patientId, date, endDate });

    let transferSourceRef;
    let transferSource;
    let authorizedBy;
    let maskedCode;
    if (transferOriginId) {
      transferSourceRef = db.collection('appointments').doc(transferOriginId);
      const codeRef = db.collection('admin_authorization_codes').doc(data.transferAdminUid);
      const doctorRef = db.collection('users').doc(data.doctorId);
      const [sourceSnap, adminSnap, codeSnap, doctorSnap] = await Promise.all([
        tx.get(transferSourceRef),
        tx.get(db.collection('users').doc(data.transferAdminUid)),
        tx.get(codeRef),
        tx.get(doctorRef),
      ]);
      if (!sourceSnap.exists) throw new functions.https.HttpsError('not-found', 'La transferencia inmediata ya no existe.');
      transferSource = sourceSnap.data();
      if (!transferSource.immediateTransfer || transferSource.patientId !== data.patientId || transferSource.transferFollowUpAppointmentId) {
        throw new functions.https.HttpsError('failed-precondition', 'La transferencia ya fue atendida o no corresponde a este paciente.');
      }
      if (Number(transferSource.immediateTransferDeadline) < Date.now()) {
        throw new functions.https.HttpsError('deadline-exceeded', 'El plazo de 24 horas para la consulta gratis ya venció.');
      }
      if (date.getTime() > Number(transferSource.immediateTransferDeadline)) {
        throw new functions.https.HttpsError('deadline-exceeded', 'La nueva cita debe iniciar dentro de las 24 horas de la transferencia.');
      }
      const normalize = value => String(value || '').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (normalize(data.reasonForConsultation) !== normalize(transferSource.immediateTransferSpecialty)) {
        throw new functions.https.HttpsError('failed-precondition', `La cita debe asignarse a ${transferSource.immediateTransferSpecialty || 'la especialidad indicada'}.`);
      }
      if (!doctorSnap.exists) throw new functions.https.HttpsError('failed-precondition', 'El médico seleccionado no está activo o no existe.');
      const doctorData = doctorSnap.data();
      const doctorSpecialties = Array.isArray(doctorData.specialties) && doctorData.specialties.length > 0
        ? doctorData.specialties
        : [doctorData.specialty].filter(Boolean);
      if (doctorData.isActive !== true || !['doctor', 'licenciado'].includes(doctorData.role)
        || !doctorSpecialties.some(specialty => normalize(specialty) === normalize(transferSource.immediateTransferSpecialty))) {
        throw new functions.https.HttpsError('failed-precondition', `El médico debe estar activo y pertenecer a ${transferSource.immediateTransferSpecialty || 'la especialidad indicada'}.`);
      }
      if (!adminSnap.exists || adminSnap.data().role !== 'admin' || adminSnap.data().isActive !== true || !codeSnap.exists || codeSnap.data().code !== String(data.transferAuthorizationCode).trim()) {
        throw new functions.https.HttpsError('permission-denied', 'El administrador o el código de autorización no es válido.');
      }
      authorizedBy = adminSnap.data().name || 'Administrador';
      const code = String(data.transferAuthorizationCode).trim();
      maskedCode = code.length > 4 ? `${code.slice(0, 2)}****${code.slice(-2)}` : '****';
    }

    tx.set(lock, { revision: Date.now() });
    const payload = { ...data, date: admin.firestore.Timestamp.fromDate(date), endDate: admin.firestore.Timestamp.fromDate(endDate), status: 'scheduled', createdAt: admin.firestore.FieldValue.serverTimestamp() };
    delete payload.transferAuthorizationCode;
    [
      'immediateTransfer', 'immediateTransferAt', 'immediateTransferBy', 'immediateTransferSpecialty',
      'immediateTransferDeadline', 'transferFollowUpAppointmentId', 'transferFollowUpCreatedAt',
      'transferOriginAppointmentId', 'transferAdminUid', 'transferFreeConsultation',
      'authorizedBy', 'authorizationCodeUsed',
    ].forEach(field => delete payload[field]);
    if (transferOriginId) {
      payload.transferFreeConsultation = true;
      payload.transferOriginAppointmentId = transferOriginId;
      payload.transferAdminUid = data.transferAdminUid;
      payload.authorizedBy = authorizedBy;
      payload.authorizationCodeUsed = maskedCode;
      payload.immediateTransferSpecialty = transferSource.immediateTransferSpecialty;
      payload.immediateTransferAt = transferSource.immediateTransferAt;
      payload.immediateTransferDeadline = transferSource.immediateTransferDeadline;
      tx.update(transferSourceRef, {
        transferFollowUpAppointmentId: ref.id,
        transferFollowUpCreatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      delete payload.transferOriginAppointmentId;
      delete payload.transferAdminUid;
      delete payload.transferFreeConsultation;
      delete payload.authorizedBy;
      delete payload.authorizationCodeUsed;
    }
    tx.create(ref, payload);
  });
  return { id: ref.id };
});
exports.updateAppointmentAtomic = functions.https.onCall(async (data, context) => {
  await requireStaff(context);
  const db = admin.firestore();
  const ref = db.collection('appointments').doc(data.id);
  const updates = data.updates || {};
  const serverManagedTransferFields = new Set([
    'immediateTransfer', 'immediateTransferAt', 'immediateTransferBy', 'immediateTransferSpecialty',
    'immediateTransferDeadline', 'transferFollowUpAppointmentId', 'transferFollowUpCreatedAt',
    'transferOriginAppointmentId', 'transferAdminUid', 'transferAuthorizationCode', 'transferFreeConsultation',
    'authorizedBy', 'authorizationCodeUsed',
  ]);
  if (Object.keys(updates).some(field => serverManagedTransferFields.has(field))) {
    throw new functions.https.HttpsError('permission-denied', 'Los datos de transferencia solo pueden modificarse mediante su flujo autorizado.');
  }
  await db.runTransaction(async tx => {
    const current = await tx.get(ref);
    if (!current.exists) throw new functions.https.HttpsError('not-found', 'La cita ya no existe.');
    const old = current.data();
    const doctorId = updates.doctorId || old.doctorId;
    const date = updates.date ? new Date(updates.date) : old.date.toDate();
    const endDate = updates.endDate ? new Date(updates.endDate) : updates.duration ? new Date(date.getTime() + Number(updates.duration) * 60000) : old.endDate.toDate();
    const start = new Date(date); start.setHours(0, 0, 0, 0);
    const end = new Date(date); end.setHours(23, 59, 59, 999);
    const q = db.collection('appointments').where('doctorId', '==', doctorId).where('date', '>=', start).where('date', '<=', end);
    const lock = db.collection('appointment_slot_locks').doc(getAppointmentSlotLockId(doctorId, date));
    await tx.get(lock);
    const snap = await tx.get(q);
    overlapError(snap.docs.map(d => ({ id: d.id, ...d.data() })), { patientId: updates.patientId || old.patientId, date, endDate }, data.id);
    tx.set(lock, { revision: Date.now() });
    const payload = { ...updates };
    if (updates.date) payload.date = admin.firestore.Timestamp.fromDate(date);
    if (updates.endDate || updates.duration) payload.endDate = admin.firestore.Timestamp.fromDate(endDate);
    if (data.auditEntry) payload.auditTrail = admin.firestore.FieldValue.arrayUnion(data.auditEntry);
    tx.update(ref, payload);
  });
  return { ok: true };
});
