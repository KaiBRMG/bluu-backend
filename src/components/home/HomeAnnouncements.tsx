'use client';

import { useEffect, useRef } from 'react';
import { Alert } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import type { NotificationDocument, NotificationType } from '@/types/firestore';

/** A notification type as an Alert status — one HeroUI tone per type. */
const TYPE_STATUS: Record<NotificationType, 'default' | 'accent' | 'success' | 'warning' | 'danger'> = {
  shift: 'accent',
  alert: 'danger',
  success: 'success',
  action: 'warning',
  onboarding: 'default',
  system: 'default',
};

function formatAnnouncementDate(ts: NotificationDocument['createdAt']): string {
  if (!ts) return '';
  return ts.toDate().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

/**
 * Announcements at the top of Home: the first thing that needs the reader.
 *
 * Side effects are unchanged from the old banner: an announcement is marked read
 * on first display, one past its expiry is dismissed, and each id is posted at
 * most once a session (the two refs).
 */
export function HomeAnnouncements({ announcements }: { announcements: NotificationDocument[] }) {
  const { user } = useAuth();
  const markedRef = useRef<Set<string>>(new Set());
  const dismissedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user || announcements.length === 0) return;

    const post = (url: string, notificationId: string) =>
      user.getIdToken().then(token => {
        if (!token) return;
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ notificationId }),
        }).catch(() => {});
      });

    for (const ann of announcements) {
      if (!ann.read && !markedRef.current.has(ann.id)) {
        markedRef.current.add(ann.id);
        void post('/api/notifications/mark-read', ann.id);
      }
      if (
        ann.announcementExpiry &&
        ann.announcementExpiry.toMillis() <= Date.now() &&
        !dismissedRef.current.has(ann.id)
      ) {
        dismissedRef.current.add(ann.id);
        void post('/api/notifications/dismiss', ann.id);
      }
    }
  }, [announcements, user]);

  if (announcements.length === 0) return null;

  return (
    <section aria-label="Announcements" className="flex flex-col gap-3">
      {announcements.map(ann => (
        <Alert key={ann.id} status={TYPE_STATUS[ann.type] ?? 'default'}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {ann.title}{' '}
              <span className="ml-2 text-xs font-normal text-muted">{formatAnnouncementDate(ann.createdAt)}</span>
            </Alert.Title>
            <Alert.Description>{ann.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      ))}
    </section>
  );
}
