import { dateLikeToMs, isAccessExpired } from '@/lib/userAccess';
import { safeTimezone, todayStr, toLocalDateStr } from '@/lib/utils/timezone';
import type { AdminFullUser } from '@/hooks/useAdminUsers';

/** Legal name, else nickname, else the login email — never blank. */
export function personLabel(user: Pick<AdminFullUser, 'firstName' | 'lastName' | 'displayName' | 'workEmail'>): string {
  return `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.displayName || user.workEmail;
}

/** `12 Jan`, with the year only when it is not this one. */
export function formatDay(ms: number, timezone: string): string {
  const year = (at: number) => toLocalDateStr(at, timezone).slice(0, 4);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTimezone(timezone),
    day: 'numeric',
    month: 'short',
    ...(year(ms) === year(Date.now()) ? {} : { year: 'numeric' }),
  }).format(new Date(ms));
}

/** `12 Jan, 14:05` — for a log, where the order of two same-day entries matters. */
export function formatDayTime(ms: number, timezone: string): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTimezone(timezone),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(ms));
  return `${formatDay(ms, timezone)}, ${time}`;
}

export interface EndDateInfo {
  label: string;
  /** `warn` = ends within a week, while it can still be acted on. */
  tone: 'neutral' | 'warn';
}

/** What to say about a freelancer's end date, or null when there is none. */
export function endDateInfo(user: Pick<AdminFullUser, 'accessExpiresAt'>, timezone: string): EndDateInfo | null {
  const ms = dateLikeToMs(user.accessExpiresAt);
  if (ms === null) return null;
  if (isAccessExpired(user)) return { label: `Ended ${formatDay(ms, timezone)}`, tone: 'neutral' };

  // Calendar days in their own zone, so "tomorrow" means tomorrow on the wall.
  const days = Math.round((Date.parse(toLocalDateStr(ms, timezone)) - Date.parse(todayStr(timezone))) / 86_400_000);
  if (days <= 0) return { label: 'Ends today', tone: 'warn' };
  if (days === 1) return { label: 'Ends tomorrow', tone: 'warn' };
  if (days <= 7) return { label: `Ends in ${days} days`, tone: 'warn' };
  return { label: `Ends ${formatDay(ms, timezone)}`, tone: 'neutral' };
}

export const endDateLabel = (user: Pick<AdminFullUser, 'accessExpiresAt'>, timezone: string): string | null =>
  endDateInfo(user, timezone)?.label ?? null;
