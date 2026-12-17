import * as React from 'react';
import { useEffect, useRef, useCallback } from 'react';
import { collection, query, where, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db } from '../../firebase/config.ts';
import { UserProfile, AppNotification } from '../../types.ts';
import { toast } from 'sonner';
import { Bell, X } from 'lucide-react';

interface NotificationPopupProps {
  user: UserProfile;
}

const DING_AUDIO_BASE64 = 'data:audio/wav;base64,UklGRl9vT19teleGFteleGFteleGZteleGFteleAAdGFteleGFteleGRteleGFteleGFteleGFteleAA==';

const playDingSound = () => {
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(600, audioContext.currentTime + 0.15);

    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.4);

    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.4);
  } catch (e) {
    console.warn('Could not play notification sound:', e);
  }
};

export const NotificationPopup: React.FC<NotificationPopupProps> = ({ user }) => {
  const lastNotificationIdRef = useRef<string | null>(null);
  const hasInitializedRef = useRef(false);

  useEffect(() => {
    if (!user?.uid) return;

    const notifRef = collection(db, 'notifications');
    const q = query(
      notifRef,
      where('read', '==', false),
      orderBy('timestamp', 'desc'),
      limit(5)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!hasInitializedRef.current) {
        hasInitializedRef.current = true;
        if (snapshot.docs.length > 0) {
          lastNotificationIdRef.current = snapshot.docs[0].id;
        }
        return;
      }

      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = change.doc.data() as AppNotification;
          const notifId = change.doc.id;
            const isForUser = data.targetUserId === user.uid || (!data.targetUserId && data.targetRole === user.role);
            if (!isForUser) return;

          if (notifId !== lastNotificationIdRef.current) {
            lastNotificationIdRef.current = notifId;

            playDingSound();

            toast.custom((t) => (
              <div className={`bg-white border-2 ${data.type === 'alert' ? 'border-red-300' : 'border-green-200'} rounded-2xl shadow-2xl p-4 max-w-sm w-full flex items-start gap-3`}>
                <div className={`p-2 ${data.type === 'alert' ? 'bg-red-100' : 'bg-green-100'} rounded-xl`}>
                  <Bell className={`w-5 h-5 ${data.type === 'alert' ? 'text-red-600' : 'text-green-600'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-800">{data.title}</p>
                  <p className="text-xs text-slate-600 mt-1">{data.message}</p>
                </div>
                <button
                  onClick={() => toast.dismiss(t)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ), { duration: 8000 });
          }
        }
      });
    }, (error) => {
      console.error('Notification listener error:', error);
    });

    return () => unsubscribe();
  }, [user?.uid]);

  return null;
};
