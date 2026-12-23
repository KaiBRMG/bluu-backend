'use client';

import { useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/firebase-config';
import { useUserData } from '@/hooks/useUserData';
import type { NotificationDocument } from '@/types/firestore';

const FIRST_DELIVERY_DELAY_MS = 5_000;

export function playNotificationSound() {
  new Audio('/mixkit-message-pop-alert-2354.mp3').play().catch(err => console.error('[Sound] play error:', err));
}

/**
 * The one live query on a person's notifications, and the desktop alert for each
 * new one. Runs in the page or in the service host, never both. What was already
 * there when it starts is delivered without alerts.
 */
export function useNotificationStream(
  uid: string | null,
  onArrived: (notification: NotificationDocument) => void,
): { notifications: NotificationDocument[]; loading: boolean } {
  const { userData } = useUserData();
  const [result, setResult] = useState<{ uid: string; notifications: NotificationDocument[] } | null>(null);

  // Read when one arrives, so a preference changed (or loaded) since then counts.
  const latest = useRef({ prefs: userData?.notificationPreferences, onArrived });
  useEffect(() => { latest.current = { prefs: userData?.notificationPreferences, onArrived }; });

  useEffect(() => {
    if (!uid) return;
    let seen: Set<string> | null = null;
    // Held back at the start: what was already there, and the newest answer since.
    let first: NotificationDocument[] | null = null;
    let newest: NotificationDocument[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const alertFor = (n: NotificationDocument) => {
      const { prefs, onArrived: tell } = latest.current;
      const sound = prefs?.soundEnabled !== false;
      if (prefs?.desktopEnabled !== false) {
        void window.electronAPI?.notifications?.show({
          title: n.title, body: n.message, playSound: sound, actionUrl: n.actionUrl,
        });
      } else if (sound && window.electronAPI) {
        playNotificationSound();
      }
      tell(n);
    };
    const deliver = (docs: NotificationDocument[]) => {
      if (seen) for (const n of docs) if (!n.read && !seen.has(n.id)) alertFor(n);
      seen = new Set(docs.map(n => n.id));
      setResult({ uid, notifications: docs });
    };

    const unsubscribe = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('userId', '==', uid),
        where('dismissedByUser', '==', false),
        orderBy('createdAt', 'desc'),
      ),
      snapshot => {
        const docs = snapshot.docs.map(d => ({ ...d.data(), id: d.id }) as NotificationDocument);
        if (seen) return deliver(docs);
        newest = docs;
        if (first) return;
        first = docs;
        timer = setTimeout(() => {
          deliver(docs);
          if (newest !== docs) deliver(newest);
        }, FIRST_DELIVERY_DELAY_MS);
      },
      error => {
        console.error('[useNotifications] Snapshot error:', error);
        setResult(prev => (prev?.uid === uid ? prev : { uid, notifications: [] }));
      },
    );
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [uid]);

  const mine = uid && result?.uid === uid ? result : null;
  return { notifications: mine?.notifications ?? NONE, loading: uid !== null && !mine };
}

const NONE: NotificationDocument[] = [];
