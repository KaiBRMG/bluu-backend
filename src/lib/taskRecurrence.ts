/**
 * When a recurring task falls due — the one definition, shared by the server
 * (the clock-out prompt) and the page (what is on today, what is next).
 *
 * Pure `YYYY-MM-DD` arithmetic: a recurrence is a calendar pattern, not an
 * instant, so nothing here takes a timezone. The CALLER decides which day "today"
 * is — always the assignee's own (`todayStr(safeTimezone(...))`).
 */
import { addCalendarDays, getMondayOfWeek } from '@/lib/utils/timezone';
import type { TaskRecurrence } from '@/types/task';

/** ISO weekday numbers, Monday first — index 0 is weekday 1. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/** 1 = Monday … 7 = Sunday. */
function isoWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

function daysInMonth(date: string): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

/** Does this recurrence fall on this calendar day? */
export function occursOn(r: TaskRecurrence, date: string): boolean {
  if (r.every === 'month') {
    // A day the month does not have falls on its last day, so the 31st never skips February.
    return Number(date.slice(8)) === Math.min(r.monthDay, daysInMonth(date));
  }
  if (!r.weekdays.includes(isoWeekday(date))) return false;
  return r.every === 'week' || (daysBetween(r.weekOf, getMondayOfWeek(date)) / 7) % 2 === 0;
}

/** The first occurrence on or after `from`. */
export function nextOccurrence(r: TaskRecurrence, from: string): string | null {
  // 31 days covers the longest gap any pattern can have (month end to month end).
  for (let i = 0; i <= 31; i++) {
    const day = addCalendarDays(from, i);
    if (occursOn(r, day)) return day;
  }
  return null;
}

/**
 * Validates and normalises a recurrence from a client or from storage. Null when
 * it is not a usable one — including a weekly pattern with no day chosen.
 */
export function parseRecurrence(v: unknown): TaskRecurrence | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (r.every === 'month') {
    const d = r.monthDay;
    return typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 31 ? { every: 'month', monthDay: d } : null;
  }
  if (r.every !== 'week' && r.every !== '2-weeks') return null;
  if (!Array.isArray(r.weekdays)) return null;
  const weekdays = [1, 2, 3, 4, 5, 6, 7].filter(d => (r.weekdays as unknown[]).includes(d));
  if (weekdays.length === 0) return null;
  if (r.every === 'week') return { every: 'week', weekdays };
  if (typeof r.weekOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.weekOf)) return null;
  if (Number.isNaN(Date.parse(`${r.weekOf}T00:00:00Z`))) return null;
  return { every: '2-weeks', weekdays, weekOf: getMondayOfWeek(r.weekOf) };
}

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}

/** "Every Monday", "Weekdays", "Mon, Thu every 2 weeks", "Monthly on the 15th". */
export function describeRecurrence(r: TaskRecurrence): string {
  if (r.every === 'month') {
    return r.monthDay === 31 ? 'Last day of the month' : `Monthly on the ${ordinal(r.monthDay)}`;
  }
  const days = r.weekdays;
  const short = days.map(d => WEEKDAYS[d - 1].slice(0, 3)).join(', ');
  if (r.every === '2-weeks') return days.length === 7 ? 'Every day, every 2 weeks' : `${short} every 2 weeks`;
  if (days.length === 7) return 'Every day';
  if (days.length === 5 && !days.includes(6) && !days.includes(7)) return 'Weekdays';
  return days.length === 1 ? `Every ${WEEKDAYS[days[0] - 1]}` : `Every ${short}`;
}
