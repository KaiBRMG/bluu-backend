import { Timestamp } from 'firebase/firestore';
import type { NotificationDocument } from '@/types/firestore';

/** What the notifications service in the host and a page say to each other. */

export const NOTIFICATIONS_SERVICE = 'notifications';
export const NOTIFICATIONS_VERSION = 1;

/** The tray and Home show the latest this many (REDESIGN.md D20). */
const PUBLISHED_MAX = 50;
/** The shell refuses a state over 256 KB, and a refused one would freeze the tray. */
const PUBLISHED_MAX_CHARS = 200_000;

/** A notification without Firestore classes, which do not survive IPC. */
type PublishedNotification = Omit<NotificationDocument, 'createdAt' | 'announcementExpiry'> & { createdAtMs: number | null };

export interface PublishedNotifications {
  uid: string;
  /** Of all of them, not only those in `items`. */
  unreadCount: number;
  items: PublishedNotification[];
}

export type NotificationsNotice =
  | { type: 'arrived'; title: string; message: string }
  | { type: 'open'; actionUrl: string };

export const countUnread = (list: { read: boolean }[]) => list.filter(n => !n.read).length;

export function toPublished(uid: string, list: NotificationDocument[]): PublishedNotifications {
  const items: PublishedNotification[] = [];
  let size = 0;
  for (const notification of list.slice(0, PUBLISHED_MAX)) {
    const item: PublishedNotification & Partial<Pick<NotificationDocument, 'createdAt' | 'announcementExpiry'>> =
      { ...notification, createdAtMs: notification.createdAt?.toMillis() ?? null };
    delete item.createdAt;
    delete item.announcementExpiry;
    size += JSON.stringify(item).length;
    if (size > PUBLISHED_MAX_CHARS) break;
    items.push(item);
  }
  return { uid, unreadCount: countUnread(list), items };
}

export function fromPublished({ items }: PublishedNotifications): NotificationDocument[] {
  return items.map(({ createdAtMs, ...rest }) => (
    { ...rest, createdAt: createdAtMs === null ? undefined : Timestamp.fromMillis(createdAtMs) } as NotificationDocument
  ));
}
