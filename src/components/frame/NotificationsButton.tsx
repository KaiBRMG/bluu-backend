'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { Button, Popover, Skeleton, toast } from '@heroui/react';
import { useNotifications } from '@/hooks/useNotifications';
import { useAuth } from '@/components/AuthProvider';
import type { NotificationDocument, NotificationType, Timestamp } from '@/types/firestore';
import { notificationTypeDot } from '@/lib/notificationTypeBadge';
import { navigateToNotificationAction } from '@/lib/notificationNavigation';

/**
 * The bell and its panel, on HeroUI (Popover). Same content and same server
 * calls as the tray it replaces; a notification's action still goes through
 * `navigateToNotificationAction`, which arms NavigationWatchdog (notifications.md
 * RULE 3). The unread dot's hue is the notification's type — data colour, kept
 * as an inline style.
 */

function relativeTime(ts: Timestamp | undefined, now: number): string {
  if (!ts) return '';
  const diffMin = Math.floor((now - ts.toMillis()) / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
}

function groupNotifications(notifications: NotificationDocument[]) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const today = new Date();
  const groups = { today: [] as NotificationDocument[], yesterday: [] as NotificationDocument[], earlier: [] as NotificationDocument[] };
  for (const n of notifications) {
    const d = n.createdAt?.toDate();
    if (d && sameDay(d, today)) groups.today.push(n);
    else if (d && sameDay(d, yesterday)) groups.yesterday.push(n);
    else groups.earlier.push(n);
  }
  return groups;
}

function TypeMark({ type, unread }: { type: NotificationType; unread: boolean }) {
  const hue = notificationTypeDot(type);
  return (
    <span
      aria-hidden
      className="mt-[0.3rem] size-2 shrink-0 rounded-full transition-[background-color,box-shadow,opacity] duration-200"
      style={{
        background: hue,
        opacity: unread ? 1 : 0.3,
        boxShadow: unread ? `0 0 0 3px ${hue}26` : `0 0 0 0 ${hue}00`,
      }}
    />
  );
}

function Row({
  notification,
  now,
  onOpen,
}: {
  notification: NotificationDocument;
  now: number;
  onOpen: (id: string, actionUrl?: string | null) => void;
}) {
  const unread = !notification.read;
  return (
    <Button
      variant="ghost"
      onPress={() => onOpen(notification.id, notification.actionUrl)}
      className={`h-auto w-full items-start justify-start gap-2.5 rounded-none border-b border-separator px-4 py-3 text-left font-normal ${unread ? 'bg-fill' : ''}`}
    >
      <TypeMark type={notification.type} unread={unread} />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className={`text-sm leading-snug ${unread ? 'font-semibold' : ''}`}>
            {notification.title}
            {unread ? <span className="sr-only"> (unread)</span> : null}
          </span>
          <span className="shrink-0 text-[11px] tabular-nums text-muted">{relativeTime(notification.createdAt, now)}</span>
        </span>
        <span className="mt-0.5 line-clamp-2 block text-xs text-muted" title={notification.message}>
          {notification.message}
        </span>
      </span>
    </Button>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden>
      {[0, 1, 2].map(i => (
        <div key={i} className="flex gap-2.5 border-b border-separator px-4 py-3">
          <Skeleton className="mt-[0.3rem] size-2 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/5 rounded" />
            <Skeleton className="h-3 w-4/5 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function NotificationsButton() {
  const { notifications, unreadCount, loading } = useNotifications();
  const { user } = useAuth();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState<'all' | 'dismiss' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [strikeKey, setStrikeKey] = useState(0);

  // The bell rings for arrivals only; the provider's first delivery is swallowed.
  const prevUnreadRef = useRef(unreadCount);
  const settledRef = useRef(false);
  useEffect(() => {
    if (loading) return;
    if (!settledRef.current) {
      settledRef.current = true;
      prevUnreadRef.current = unreadCount;
      return;
    }
    if (unreadCount > prevUnreadRef.current) setStrikeKey(k => k + 1);
    prevUnreadRef.current = unreadCount;
  }, [loading, unreadCount]);

  // Keep the stamps honest while the panel is open.
  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [isOpen]);

  async function post(url: string, body: unknown) {
    const idToken = await user?.getIdToken();
    if (!idToken) throw new Error('Not signed in');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  }

  async function open(notificationId: string, actionUrl?: string | null) {
    try {
      await post('/api/notifications/mark-read', { notificationId });
    } catch (err) {
      console.error('[Notifications] mark-read error:', err);
      toast.danger("Couldn't mark that as read.");
    }
    if (actionUrl) {
      navigateToNotificationAction(router, actionUrl);
      setIsOpen(false);
    }
  }

  async function markAll() {
    if (busy || unreadCount === 0) return;
    const count = unreadCount;
    setBusy('all');
    try {
      await post('/api/notifications/mark-read', { all: true });
      toast.success(count === 1 ? 'Marked 1 notification as read.' : `Marked ${count} notifications as read.`);
    } catch (err) {
      console.error('[Notifications] mark-all-read error:', err);
      toast.danger("Couldn't mark everything as read.");
    } finally {
      setBusy(null);
    }
  }

  async function dismissRead() {
    if (busy) return;
    const count = notifications.filter(n => n.read && !n.announcement).length;
    setBusy('dismiss');
    try {
      await post('/api/notifications/dismiss', {});
      toast.success(count === 1 ? 'Cleared 1 read notification.' : `Cleared ${count} read notifications.`);
    } catch (err) {
      console.error('[Notifications] dismiss error:', err);
      toast.danger("Couldn't clear those notifications.");
    } finally {
      setBusy(null);
    }
  }

  const grouped = useMemo(() => groupNotifications(notifications), [notifications]);
  const hasRead = notifications.some(n => n.read && !n.announcement);
  const sections: Array<[string, NotificationDocument[]]> = [
    ['Today', grouped.today],
    ['Yesterday', grouped.yesterday],
    ['Earlier', grouped.earlier],
  ];

  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={open => {
        if (open) setNow(Date.now());
        setIsOpen(open);
      }}
    >
      <Button
        isIconOnly
        variant="ghost"
        size="sm"
        className="relative shrink-0"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
      >
        {/* Keyed so each arrival restarts the swing. */}
        <span key={strikeKey} className={strikeKey > 0 ? 'block notification-bell-strike' : 'block'}>
          <Bell className="size-5" aria-hidden />
        </span>
        {unreadCount > 0 ? (
          <span
            key={`badge-${strikeKey}`}
            className="notification-badge-in absolute -right-0.5 -top-0.5 flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-danger px-0.5 text-[10px] font-bold leading-none tabular-nums text-danger-foreground"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </Button>
      <Popover.Content placement="bottom end" className="w-96 max-w-[calc(100vw-2rem)] p-0">
        <Popover.Dialog aria-label="Notifications" className="flex max-h-[480px] flex-col overflow-hidden p-0">
          <div className="flex shrink-0 items-center justify-between border-b border-separator px-4 py-3">
            <Popover.Heading className="text-sm font-semibold">Notifications</Popover.Heading>
            <div className="flex items-center gap-1">
              {unreadCount > 0 ? (
                <Button size="sm" variant="ghost" onPress={markAll} isDisabled={busy !== null}>
                  <CheckCheck className="size-4" aria-hidden />
                  Mark all read
                </Button>
              ) : null}
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={dismissRead}
                isDisabled={busy !== null || !hasRead}
                aria-label="Clear read notifications"
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <LoadingRows />
            ) : notifications.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm">Nothing outstanding.</p>
                <p className="mt-1 text-xs text-muted">Shift, request and approval activity lands here.</p>
              </div>
            ) : (
              sections.map(([label, items]) =>
                items.length === 0 ? null : (
                  <div key={label}>
                    <div className="sticky top-0 z-10 border-b border-separator bg-overlay px-4 py-1.5 text-xs font-medium text-muted">
                      {label}
                    </div>
                    {items.map(n => (
                      <Row key={n.id} notification={n} now={now} onOpen={open} />
                    ))}
                  </div>
                ),
              )
            )}
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
