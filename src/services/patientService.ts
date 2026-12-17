import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    getDocs,
    getDoc,
    query,
    where,
    orderBy,
    limit,
    startAfter,
    DocumentSnapshot,
    serverTimestamp
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { Patient, Consultation, Appointment } from '../types';

const COLLECTION_NAME = 'patients';

// --- FUNCIONES EXPORTADAS INDIVIDUALMENTE (Legacy Support) ---

const normalizeText = (text: string): string =>
    text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export const searchPatients = async (searchTerm: string): Promise<Patient[]> => {
    if (!searchTerm) return [];

    const trimmed = searchTerm.trim();
    const normalizedTerm = normalizeText(trimmed);

    // Opción A: Buscar por DPI (Exacto)
    const qDpi = query(collection(db, COLLECTION_NAME), where('dpi', '==', trimmed));
    const snapDpi = await getDocs(qDpi);
    if (!snapDpi.empty) {
        return snapDpi.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient));
    }

    // Opción B: Buscar por BillingCode (Exacto)
    const qCode = query(collection(db, COLLECTION_NAME), where('billingCode', '==', trimmed));
    const snapCode = await getDocs(qCode);
    if (!snapCode.empty) {
        return snapCode.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient));
    }

    // Opción C: Buscar por nombre usando prefijo Firestore (intenta con cada palabra del término)
    const words = trimmed.split(/\s+/).filter(w => w.length >= 2);
    const wordsToTry = words.length > 0 ? words : [trimmed];

    for (const word of wordsToTry) {
        const capitalizedWord = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        const variants = [word, capitalizedWord];
        const uniqueVariants = [...new Set(variants)];

        for (const variant of uniqueVariants) {
            const prefixEnd = variant.slice(0, -1) + String.fromCharCode(variant.charCodeAt(variant.length - 1) + 1);
            const qPrefix = query(
                collection(db, COLLECTION_NAME),
                where('fullName', '>=', variant),
                where('fullName', '<', prefixEnd),
                limit(500)
            );
            const snapPrefix = await getDocs(qPrefix);
            if (!snapPrefix.empty) {
                const prefixResults = snapPrefix.docs
                    .map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient))
                    .filter(p => {
                        const normalizedName = normalizeText(p.fullName || '');
                        return normalizedName.includes(normalizedTerm)
                            || normalizedTerm.split(/\s+/).every(w => normalizedName.includes(w));
                    });
                if (prefixResults.length > 0) return prefixResults;
            }
        }
    }

    // Opción D: Fallback - recorrer TODA la base de datos
    const PAGE_SIZE = 5000;
    let allMatched: Patient[] = [];
    let lastSnap: DocumentSnapshot | null = null;

    // eslint-disable-next-line no-constant-condition
    while (true) {
        let qBatch;
        if (lastSnap) {
            qBatch = query(collection(db, COLLECTION_NAME), orderBy('fullName', 'asc'), startAfter(lastSnap), limit(PAGE_SIZE));
        } else {
            qBatch = query(collection(db, COLLECTION_NAME), orderBy('fullName', 'asc'), limit(PAGE_SIZE));
        }
        const snapBatch = await getDocs(qBatch);
        if (snapBatch.empty) break;

        const batchPatients = snapBatch.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient));
        const matched = batchPatients.filter(p => {
            const normalizedName = normalizeText(p.fullName || '');
            return normalizedName.includes(normalizedTerm)
                || normalizedTerm.split(/\s+/).every(w => normalizedName.includes(w))
                || p.id.includes(trimmed);
        });
        allMatched = [...allMatched, ...matched];

        if (snapBatch.docs.length < PAGE_SIZE) break;
        lastSnap = snapBatch.docs[snapBatch.docs.length - 1];
    }

    return allMatched;
};

export const getPatientByDPI = async (id: string): Promise<Patient | null> => {
    // 1. Intentar buscar por Document ID (Lo más común)
    const docRef = doc(db, COLLECTION_NAME, id);
    try {
        const snap = await getDoc(docRef);
        if (snap.exists()) {
            const data = snap.data() as any;
            // Asegurar que el ID del objeto sea el ID del documento, no el campo 'id' interno si existe
            return { ...data, id: snap.id } as Patient;
        }
    } catch (e) {
        console.log("Error fetching by Doc ID, trying query...", e);
    }

    // 2. Fallback: Buscar por campo 'id' (ID interno/legacy)
    // Esto soluciona el caso donde la cita guardó el ID interno en lugar del Doc ID
    try {
        const q = query(collection(db, COLLECTION_NAME), where('id', '==', id));
        const querySnap = await getDocs(q);
        if (!querySnap.empty) {
            const d = querySnap.docs[0];
            const data = d.data() as any;
            return { ...data, id: d.id } as Patient;
        }

        // 3. Fallback: Buscar por 'billingCode'
        const q2 = query(collection(db, COLLECTION_NAME), where('billingCode', '==', id));
        const querySnap2 = await getDocs(q2);
        if (!querySnap2.empty) {
            const d = querySnap2.docs[0];
            const data = d.data() as any;
            return { ...data, id: d.id } as Patient;
        }

        // 4. Fallback: Buscar por 'dpi'
        const q3 = query(collection(db, COLLECTION_NAME), where('dpi', '==', id));
        const querySnap3 = await getDocs(q3);
        if (!querySnap3.empty) {
            const d = querySnap3.docs[0];
            const data = d.data() as any;
            return { ...data, id: d.id } as Patient;
        }
    } catch (e) {
        console.error("Error searching patient fallback", e);
    }

    return null;
};

export const createPatient = async (data: any): Promise<string> => {
    const payload = { ...data };
    if (!payload.billingCode) delete payload.billingCode;
    if (!payload.dpi) delete payload.dpi;
    const docRef = await addDoc(collection(db, COLLECTION_NAME), {
        ...payload,
        createdAt: serverTimestamp()
    });
    return docRef.id;
};

const normalizePatientName = (name: string) => {
    return name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const isSamePatientName = (left: string, right: string) => {
    const a = normalizePatientName(left);
    const b = normalizePatientName(right);
    if (!a || !b) return false;
    return a === b;
};

export const checkPatientDuplicates = async ({
    fullName,
    billingCode,
    dpi,
    excludeId
}: {
    fullName?: string;
    billingCode?: string;
    dpi?: string;
    excludeId?: string;
}) => {
    const trimmedName = (fullName || '').trim();
    const trimmedCode = (billingCode || '').trim();
    const trimmedDpi = (dpi || '').trim();
    let billingCodeMatch: Patient | null = null;
    let dpiMatch: Patient | null = null;
    let nameMatch: Patient | null = null;

    if (trimmedCode) {
        const codeQuery = query(collection(db, COLLECTION_NAME), where('billingCode', '==', trimmedCode));
        const codeSnap = await getDocs(codeQuery);
        const codeMatch = codeSnap.docs
            .map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient))
            .find(p => p.id !== excludeId);
        if (codeMatch) billingCodeMatch = codeMatch;
    }

    if (trimmedDpi && trimmedDpi !== '000') {
        const dpiQuery = query(collection(db, COLLECTION_NAME), where('dpi', '==', trimmedDpi));
        const dpiSnap = await getDocs(dpiQuery);
        const dpiFound = dpiSnap.docs
            .map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient))
            .find(p => p.id !== excludeId);
        if (dpiFound) dpiMatch = dpiFound;
    }

    if (trimmedName) {
        // Recorrer TODA la base de datos para verificar duplicados de nombre
        const BATCH_SIZE = 2000;
        let lastDocSnap: DocumentSnapshot | null = null;
        let found = false;

        // eslint-disable-next-line no-constant-condition
        while (!found) {
            let nameQuery;
            if (lastDocSnap) {
                nameQuery = query(collection(db, COLLECTION_NAME), orderBy('fullName', 'asc'), startAfter(lastDocSnap), limit(BATCH_SIZE));
            } else {
                nameQuery = query(collection(db, COLLECTION_NAME), orderBy('fullName', 'asc'), limit(BATCH_SIZE));
            }
            const nameSnap = await getDocs(nameQuery);
            if (nameSnap.empty) break;

            const candidates = nameSnap.docs.map(doc => ({ ...(doc.data() as any), id: doc.id } as Patient));
            const match = candidates.find(p => p.id !== excludeId && p.fullName && isSamePatientName(trimmedName, p.fullName));
            if (match) {
                nameMatch = match;
                found = true;
            }

            if (nameSnap.docs.length < BATCH_SIZE) break;
            lastDocSnap = nameSnap.docs[nameSnap.docs.length - 1];
        }
    }

    return { billingCodeMatch, dpiMatch, nameMatch };
};

export const deleteWaitingConsultation = async (consultationId: string) => {
    await deleteDoc(doc(db, 'consultations', consultationId));
};

export const getPatientConsultations = async (patientId: string, patientName?: string, patientBillingCode?: string, patientDpi?: string): Promise<Consultation[]> => {
    try {
        const consultationMap = new Map<string, Consultation>();
        const appointmentMap = new Map<string, Appointment>();

        // Strategy 1: Query by patientId
        const q1 = query(collection(db, 'consultations'), where('patientId', '==', patientId), limit(100));
        const snap1 = await getDocs(q1);
        snap1.docs.forEach(d => consultationMap.set(d.id, { ...(d.data() as any), id: d.id } as Consultation));

        // Strategy 2: Query by patientName
        if (patientName) {
            const q2 = query(collection(db, 'consultations'), where('patientName', '==', patientName), limit(100));
            const snap2 = await getDocs(q2);
            snap2.docs.forEach(d => {
                if (!consultationMap.has(d.id)) consultationMap.set(d.id, { ...(d.data() as any), id: d.id } as Consultation);
            });
        }

        // Strategy 3: Query by billingCode
        if (patientBillingCode) {
            const q3 = query(collection(db, 'consultations'), where('patientId', '==', patientBillingCode), limit(100));
            const snap3 = await getDocs(q3);
            snap3.docs.forEach(d => {
                if (!consultationMap.has(d.id)) consultationMap.set(d.id, { ...(d.data() as any), id: d.id } as Consultation);
            });
        }

        // Strategy 4: Query by DPI
        if (patientDpi && patientDpi !== '000') {
            const q4 = query(collection(db, 'consultations'), where('patientId', '==', patientDpi), limit(100));
            const snap4 = await getDocs(q4);
            snap4.docs.forEach(d => {
                if (!consultationMap.has(d.id)) consultationMap.set(d.id, { ...(d.data() as any), id: d.id } as Consultation);
            });
        }

        // Filter to finished/delivered only
        const consultations = Array.from(consultationMap.values())
            .filter(c => c.status === 'finished' || c.status === 'delivered');

        const consultationAppointmentIds = new Set(
            consultations.map(c => c.appointmentId).filter(Boolean) as string[]
        );

        // Same multi-strategy approach for appointments
        const aq1 = query(collection(db, 'appointments'), where('patientId', '==', patientId), limit(100));
        const asnap1 = await getDocs(aq1);
        asnap1.docs.forEach(d => appointmentMap.set(d.id, { ...(d.data() as any), id: d.id } as Appointment));

        if (patientName) {
            const aq2 = query(collection(db, 'appointments'), where('patientName', '==', patientName), limit(100));
            const asnap2 = await getDocs(aq2);
            asnap2.docs.forEach(d => {
                if (!appointmentMap.has(d.id)) appointmentMap.set(d.id, { ...(d.data() as any), id: d.id } as Appointment);
            });
        }

        if (patientBillingCode) {
            const aq3 = query(collection(db, 'appointments'), where('patientId', '==', patientBillingCode), limit(100));
            const asnap3 = await getDocs(aq3);
            asnap3.docs.forEach(d => {
                if (!appointmentMap.has(d.id)) appointmentMap.set(d.id, { ...(d.data() as any), id: d.id } as Appointment);
            });
        }

        if (patientDpi && patientDpi !== '000') {
            const aq4 = query(collection(db, 'appointments'), where('patientId', '==', patientDpi), limit(100));
            const asnap4 = await getDocs(aq4);
            asnap4.docs.forEach(d => {
                if (!appointmentMap.has(d.id)) appointmentMap.set(d.id, { ...(d.data() as any), id: d.id } as Appointment);
            });
        }

        const appointmentFichas = Array.from(appointmentMap.values())
            .filter(appt => {
                if (consultationAppointmentIds.has(appt.id || '')) return false;
                if (['cancelled', 'no_show'].includes(appt.status)) return false;
                return appt.status === 'completed' || appt.status === 'in_progress';
            })
            .map(appt => {
                const dateValue = appt.date as any;
                const dateMs = dateValue?.toDate
                    ? dateValue.toDate().getTime()
                    : dateValue?.seconds
                        ? new Date(dateValue.seconds * 1000).getTime()
                        : new Date(dateValue).getTime();
                return {
                    id: `appt_${appt.id}`,
                    status: 'finished' as const,
                    patientId: appt.patientId,
                    patientName: appt.patientName,
                    doctorId: appt.doctorId,
                    doctorName: appt.doctorName,
                    date: dateMs,
                    appointmentId: appt.id,
                    specialtyData: appt.residentSpecialtyData || {},
                    specialtyFormId: appt.residentSpecialtyFormId,
                    specialtyFormName: appt.residentSpecialtyFormName,
                    reason: appt.reason || '',
                    reasonForConsultation: appt.reasonForConsultation || ''
                } as Consultation;
            });

        return [...consultations, ...appointmentFichas].sort((a, b) => a.date - b.date);
    } catch (error) {
        console.error("Error fetching patient consultations:", error);
        return [];
    }
};

export const getPatientImportantNotices = async (patientId: string): Promise<Consultation[]> => {
    try {
        const q = query(
            collection(db, 'consultations'),
            where('patientId', '==', patientId)
        );
        const snap = await getDocs(q);
        return snap.docs
            .map(doc => ({ ...(doc.data() as any), id: doc.id } as Consultation))
            .filter(c => (c.status === 'finished' || c.status === 'delivered') && c.importantNotices && c.importantNotices.trim().length > 0)
            .sort((a, b) => a.date - b.date);
    } catch (error) {
        console.error("Error fetching patient important notices:", error);
        return [];
    }
};

import { logAuditAction } from './auditService';

export const updateConsultation = async (patientId: string, consultationId: string, data: Partial<Consultation>, userEmail: string) => {
    const consultRef = doc(db, 'consultations', consultationId);

    // Update main fields
    await updateDoc(consultRef, {
        ...data,
        updatedAt: serverTimestamp(),
        updatedBy: userEmail
    });

    // Log Audit
    await logAuditAction(userEmail, "UPDATE_CONSULTATION", `Consulta ${consultationId} del paciente ${patientId} actualizada`);
};

// --- OBJECTO SERVICE UNIFICADO (Nuevo Estándar) ---

export const patientService = {
    async getPaginated(limitCount: number, lastDoc: DocumentSnapshot | null = null) {
        let q;

        if (lastDoc) {
            q = query(
                collection(db, COLLECTION_NAME),
                orderBy('fullName', 'asc'),
                startAfter(lastDoc),
                limit(limitCount)
            );
        } else {
            q = query(
                collection(db, COLLECTION_NAME),
                orderBy('fullName', 'asc'),
                limit(limitCount)
            );
        }

        const snapshot = await getDocs(q);
        const patients = snapshot.docs.map(doc => ({
            ...(doc.data() as any),
            id: doc.id
        } as Patient));

        return {
            patients,
            lastDoc: snapshot.docs[snapshot.docs.length - 1] || null,
            hasMore: snapshot.docs.length === limitCount
        };
    },

    async getAll() {
        const q = query(
            collection(db, COLLECTION_NAME),
            orderBy('fullName', 'asc'),
            limit(500)
        );
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({
            ...doc.data(),
            id: doc.id
        } as Patient));
    },

    async getByAssignedAsistente(asistenteId: string): Promise<Patient[]> {
        const q = query(
            collection(db, COLLECTION_NAME),
            where('assignedAsistenteId', '==', asistenteId),
            limit(500)
        );
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({
            ...doc.data(),
            id: doc.id
        } as Patient));
    },

    /**
     * Asigna automáticamente una asistente de acompañamiento al paciente.
     * Se dispara cuando la cita es de una especialidad objetivo
     * (Epilepsia, Parkinson, Dolor Agudo, Tumores Cerebrales).
     * Si ya hay una asignada, no la cambia.
     */
    async autoAssignAsistente(patientId: string, specialty?: string): Promise<boolean> {
        if (!patientId || !specialty) return false;
        const norm = specialty.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const isTarget = ['epilepsia', 'parkinson', 'dolor', 'tumor'].some(k => norm.includes(k));
        if (!isTarget) return false;

        // Verificar si ya tiene asistente asignado
        const patRef = doc(db, COLLECTION_NAME, patientId);
        const patSnap = await getDoc(patRef);
        if (!patSnap.exists()) return false;
        if ((patSnap.data() as Patient).assignedAsistenteId) return false;

        // Tomar la primera asistente activa (una sola usuaria por ahora; función reutilizable para round-robin futuro)
        const usersSnap = await getDocs(query(
            collection(db, 'users'),
            where('role', '==', 'asistente'),
            where('isActive', '==', true),
            limit(1)
        ));
        if (usersSnap.empty) return false;
        const asistenteId = usersSnap.docs[0].id;

        await updateDoc(patRef, { assignedAsistenteId: asistenteId });
        return true;
    },

    async create(data: any) {
        return createPatient(data);
    },

    async search(term: string) {
        return searchPatients(term);
    },

    async getHistory(patientId: string, patientName?: string, patientBillingCode?: string, patientDpi?: string) {
        return getPatientConsultations(patientId, patientName, patientBillingCode, patientDpi);
    },

    async getImportantNotices(patientId: string) {
        return getPatientImportantNotices(patientId);
    },

    async updateBillingCode(patientId: string, billingCode: string) {
        // Resolver correctamente el ID del documento en Firestore,
        // ya que en algunas citas se guarda el ID interno en el campo 'id'
        // y NO el ID del documento.
        const tryDocRef = doc(db, COLLECTION_NAME, patientId);
        try {
            const snap = await getDoc(tryDocRef);
            if (snap.exists()) {
                await updateDoc(tryDocRef, { billingCode });
                return;
            }
        } catch { }

        // Fallback: buscar por campo 'id' (ID interno/legacy)
        const q = query(collection(db, COLLECTION_NAME), where('id', '==', patientId));
        const qs = await getDocs(q);
        if (!qs.empty) {
            const d = qs.docs[0];
            const ref = doc(db, COLLECTION_NAME, d.id);
            await updateDoc(ref, { billingCode });
            return;
        }

        // Último intento: buscar por billingCode si el input coincide (poco probable aquí)
        const q2 = query(collection(db, COLLECTION_NAME), where('billingCode', '==', patientId));
        const qs2 = await getDocs(q2);
        if (!qs2.empty) {
            const d = qs2.docs[0];
            const ref = doc(db, COLLECTION_NAME, d.id);
            await updateDoc(ref, { billingCode });
            return;
        }

        // Último intento: buscar por dpi
        const q3 = query(collection(db, COLLECTION_NAME), where('dpi', '==', patientId));
        const qs3 = await getDocs(q3);
        if (!qs3.empty) {
            const d = qs3.docs[0];
            const ref = doc(db, COLLECTION_NAME, d.id);
            await updateDoc(ref, { billingCode });
            return;
        }

        throw new Error('Paciente no encontrado para actualizar código de facturación');
    }
};
