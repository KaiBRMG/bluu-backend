import { parseDate } from '@internationalized/date';

/** `YYYY-MM-DD` → a CalendarDate, with no timezone in between; null when empty or malformed. */
export function toCalendarDate(value: string) {
  try {
    return value ? parseDate(value) : null;
  } catch {
    return null;
  }
}
