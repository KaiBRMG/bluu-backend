'use client';

import { useRouter } from 'next/navigation';
import { Card, Skeleton } from '@heroui/react';
// A notification is a list row, not a HeroUI button (see NotificationsButton).
import { Button as RowButton } from 'react-aria-components';
import { useNotifications } from '@/hooks/useNotifications';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { notificationTypeDot } from '@/lib/notificationTypeBadge';
import { navigateToNotificationAction } from '@/lib/notificationNavigation';
import type { NotificationDocument } from '@/types/firestore';

function TypeDot({ type }: { type: NotificationDocument['type'] }) {
  // Data colour, from the one type → hue map the tray also uses.
  return <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: notificationTypeDot(type) }} />;
}

/**
 * Unread notifications on Home. Opening one marks it read and then goes through
 * `navigateToNotificationAction`, the only place an `actionUrl` is acted on
 * (notifications.md RULE 3). A notification with nowhere to go is not a
 * control, so it renders as text.
 */
export function NotificationsCard() {
  const { notifications, loading } = useNotifications();
  const authFetch = useAuthFetch();
  const router = useRouter();
  useBootPhase('home-notifications', loading);
  const unread = notifications.filter(n => !n.read && !n.announcement);

  async function open(notificationId: string, actionUrl?: string | null) {
    try {
      await authFetch('/api/notifications/mark-read', { method: 'POST', body: JSON.stringify({ notificationId }) });
    } catch (err) {
      console.error('[NotificationsCard] mark-read error:', err);
    }
    navigateToNotificationAction(router, actionUrl);
  }

  return (
    <Card>
      <Card.Header className="flex-row items-center gap-2">
        <Card.Title>Notifications</Card.Title>
        {unread.length > 0 && <span className="tabular-nums text-muted">{unread.length}</span>}
      </Card.Header>
      <Card.Content>
        {loading ? (
          <div className="flex flex-col gap-3" aria-hidden>
            {[0, 1].map(i => (
              <div key={i} className="flex gap-3">
                <Skeleton className="mt-1.5 size-2 shrink-0 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/5 rounded-md" />
                  <Skeleton className="h-3 w-4/5 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ) : unread.length === 0 ? (
          <p className="text-sm text-muted">No unread notifications.</p>
        ) : (
          <ul className="-mx-2 flex max-h-80 flex-col overflow-y-auto">
            {unread.map(n => {
              const body = (
                <>
                  <TypeDot type={n.type} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug text-foreground">{n.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{n.message}</span>
                  </span>
                </>
              );
              return (
                <li key={n.id} className="border-b border-separator last:border-b-0">
                  {n.actionUrl ? (
                    <RowButton
                      onPress={() => void open(n.id, n.actionUrl)}
                      className="flex w-full cursor-pointer items-start gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                    >
                      {body}
                    </RowButton>
                  ) : (
                    <div className="flex items-start gap-3 px-2 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
}
