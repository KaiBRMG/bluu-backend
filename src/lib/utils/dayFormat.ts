const DAY = { day: 'numeric', month: 'short', year: 'numeric' } as const;

/**
 * A stored due date (`YYYY-MM-DD`, optionally with `THH:mm`) as it was
 * written: a calendar day reads the same in every timezone.
 */
export function formatDueDay(dueDate: string | null | undefined): string {
  if (!dueDate) return 'No due date';
  const [date, time] = dueDate.split('T');
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return dueDate;
  const text = day.toLocaleDateString('en-GB', { ...DAY, timeZone: 'UTC' });
  return time ? `${text}, ${time.slice(0, 5)}` : text;
}

/** The day a moment fell on, in the given timezone. */
export function formatStamp(iso: string | null | undefined, timeZone: string): string {
  return iso ? new Date(iso).toLocaleDateString('en-GB', { ...DAY, timeZone }) : '—';
}
