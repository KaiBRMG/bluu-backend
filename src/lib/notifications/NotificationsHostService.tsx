'use client';

import { useCallback, useEffect } from 'react';
import { installHostBridge } from '@/lib/services/hostBridge';
import type { HostServiceProps } from '@/lib/services/hostServices';
import { useHostClaim } from '@/lib/services/useHostClaim';
import type { NotificationDocument } from '@/types/firestore';
import { NOTIFICATIONS_SERVICE, NOTIFICATIONS_VERSION, toPublished, type NotificationsNotice } from './protocol';
import { playNotificationSound, useNotificationStream } from './useNotificationStream';

/**
 * Notifications in the service host: one listener, one banner and one sound per
 * machine. Pages draw the list from what it publishes (`useNotifications`).
 */
export default function NotificationsHostService({ host, generation, uid }: HostServiceProps) {
  const tell = useCallback((notice: NotificationsNotice) => {
    void host.notice(NOTIFICATIONS_SERVICE, notice, 'active');
  }, [host]);

  // Banners from every service and from the pages land here: the shell has
  // already brought the window forward, and the page in front follows the link.
  useEffect(() => {
    installHostBridge(host);
    const offs = [
      host.native.notifications.onNavigate(actionUrl => tell({ type: 'open', actionUrl })),
      host.native.notifications.onPlaySound(playNotificationSound),
    ];
    return () => offs.forEach(off => off());
  }, [host, tell]);

  const claimed = useHostClaim({ host, generation }, NOTIFICATIONS_SERVICE, NOTIFICATIONS_VERSION);
  const onArrived = useCallback(
    (n: NotificationDocument) => tell({ type: 'arrived', title: n.title, message: n.message }),
    [tell],
  );
  const { notifications, loading } = useNotificationStream(claimed ? uid : null, onArrived);

  useEffect(() => {
    if (!claimed || loading) return;
    void host.publish(NOTIFICATIONS_SERVICE, toPublished(uid, notifications), { hold: false, resume: null });
  }, [host, claimed, loading, uid, notifications]);

  return null;
}
