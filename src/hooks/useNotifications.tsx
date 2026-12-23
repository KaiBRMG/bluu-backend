'use client';
import { createContext, useContext, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/AuthProvider';
import type { NotificationDocument } from '@/types/firestore';
import { navigateToNotificationAction } from '@/lib/notificationNavigation';
import {
  NOTIFICATIONS_SERVICE, countUnread, fromPublished,
  type NotificationsNotice, type PublishedNotifications,
} from '@/lib/notifications/protocol';
import { playNotificationSound, useNotificationStream } from '@/lib/notifications/useNotificationStream';
import { usePublishedState } from '@/lib/services/usePublishedState';
import { useServiceOwner } from '@/lib/services/useServiceOwner';

interface NotificationsContextType {
  notifications: NotificationDocument[];
  unreadCount: number;
  loading: boolean;
}

const NotificationsContext = createContext<NotificationsContextType>({
  notifications: [],
  unreadCount: 0,
  loading: true,
});

const showArrived = ({ title, message }: { title: string; message: string }) => {
  toast(title, { description: message, position: 'top-left' });
};

/**
 * A person's notifications. The listener, the desktop banner and the sound run
 * here, or once per machine in the desktop shell's service host; the list and
 * the in-app toast are always drawn by the page.
 */
export function NotificationsProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { user } = useAuth();
  const router = useRouter();
  const uid = user?.uid ?? null;
  const owner = useServiceOwner(NOTIFICATIONS_SERVICE, uid, 'Notifications');
  const elsewhere = owner === 'host' || owner === 'stopped';

  const own = useNotificationStream(owner === 'page' ? uid : null, showArrived);
  const published = usePublishedState<PublishedNotifications>(NOTIFICATIONS_SERVICE, uid, elsewhere);

  // A click on a banner. The OS removes the banner at once, so a transition that
  // never commits would strand the person with no way back to where they were
  // being sent. `navigateToNotificationAction` arms `NavigationWatchdog`.
  // Each of these channels reaches either this page or the host, never both.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.notifications) return;
    api.notifications.onNavigate(url => navigateToNotificationAction(router, url));
    api.notifications.onPlaySound(playNotificationSound);
    const offNotice = api.services?.onNotice(({ service, payload }) => {
      if (service !== NOTIFICATIONS_SERVICE) return;
      const notice = payload as NotificationsNotice;
      if (notice.type === 'arrived') showArrived(notice);
      else navigateToNotificationAction(router, notice.actionUrl);
    });
    return () => {
      api.notifications.removeNavigateListener();
      api.notifications.removePlaySoundListener();
      offNotice?.();
    };
  }, [router]);

  const value = useMemo<NotificationsContextType>(() => {
    if (published) {
      return { notifications: fromPublished(published), unreadCount: published.unreadCount, loading: false };
    }
    if (owner === 'page') return { ...own, unreadCount: countUnread(own.notifications) };
    return { notifications: [], unreadCount: 0, loading: uid !== null && owner !== 'stopped' };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `own` is a new object every render
  }, [published, owner, own.notifications, own.loading, uid]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
