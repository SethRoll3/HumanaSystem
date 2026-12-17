import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { AmiguisSession } from '../types';

const COLLECTION = 'amiguis_sessions';

const mapSession = (id: string, data: any): AmiguisSession => ({
  id,
  ...(data as Omit<AmiguisSession, 'id'>),
});

export const amiguisSessionService = {
  async getByAppointment(appointmentId: string): Promise<AmiguisSession | null> {
    if (!appointmentId) return null;
    const snap = await getDoc(doc(db, COLLECTION, appointmentId));
    if (!snap.exists()) return null;
    return mapSession(snap.id, snap.data());
  },

  async getById(sessionId: string): Promise<AmiguisSession | null> {
    const snap = await getDoc(doc(db, COLLECTION, sessionId));
    if (!snap.exists()) return null;
    return mapSession(snap.id, snap.data());
  },

  async create(session: Omit<AmiguisSession, 'id'>): Promise<AmiguisSession> {
    if (!session.appointmentId) {
      throw new Error('La sesión de Amiguis requiere una cita.');
    }
    const ref = doc(db, COLLECTION, session.appointmentId);
    const now = Date.now();
    const batch = writeBatch(db);
    batch.set(ref, { ...session, startedAt: session.startedAt || now, updatedAt: now });
    batch.update(doc(db, 'appointments', session.appointmentId), {
      amiguisSessionId: ref.id,
      amiguisStartedAt: session.startedAt || now,
    });
    await batch.commit();
    return { ...session, id: ref.id, startedAt: session.startedAt || now, updatedAt: now };
  },

  async update(sessionId: string, data: Partial<AmiguisSession>): Promise<void> {
    await updateDoc(doc(db, COLLECTION, sessionId), {
      ...data,
      updatedAt: Date.now(),
    });
  },

  async finalize(
    sessionId: string,
    appointmentId: string,
    data: Partial<AmiguisSession>,
    userId: string,
    userName: string,
  ): Promise<number> {
    const finalizedAt = Date.now();
    const batch = writeBatch(db);
    batch.update(doc(db, COLLECTION, sessionId), {
      ...data,
      status: 'finalized',
      finalizedAt,
      finalizedBy: userId,
      finalizedByName: userName,
      updatedAt: finalizedAt,
    });
    if (appointmentId) {
      batch.update(doc(db, 'appointments', appointmentId), {
        amiguisSessionId: sessionId,
        amiguisFinalizedAt: finalizedAt,
        amiguisFinalizedBy: userId,
      });
    }
    await batch.commit();
    return finalizedAt;
  },

  async listForAssistant(assistantId: string): Promise<AmiguisSession[]> {
    const snap = await getDocs(query(
      collection(db, COLLECTION),
      where('assistantId', '==', assistantId),
      limit(300),
    ));
    return snap.docs
      .map(docSnap => mapSession(docSnap.id, docSnap.data()))
      .filter(session => session.status === 'finalized')
      .sort((a, b) => (b.finalizedAt || b.startedAt) - (a.finalizedAt || a.startedAt));
  },

  async listAll(): Promise<AmiguisSession[]> {
    const snap = await getDocs(query(
      collection(db, COLLECTION),
      orderBy('startedAt', 'desc'),
      limit(300),
    ));
    return snap.docs.map(docSnap => mapSession(docSnap.id, docSnap.data()));
  },
};
