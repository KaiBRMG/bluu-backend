/**
 * "12m ago". `now` is a parameter so a caller that re-renders on a timer gets a
 * value that actually changes.
 */
export function relativeTime(msSince: number | null, now = Date.now()): string | null {
  if (!msSince) return null;
  const diff = now - msSince;
  if (diff < 0) return 'just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(msSince).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
