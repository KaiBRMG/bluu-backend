interface CacheEntry<T> {
  data: T;
  cachedAt: number;
}

/**
 * When this page load began, if it was a reload; otherwise 0.
 *
 * Reload in the desktop shell's bar is the app's only refresh control, but
 * `sessionStorage` outlives a reload. So anything cached before one counts as
 * expired, whatever its TTL; a page that navigates keeps its cache as before.
 */
let reloadedAt: number | null = null;
function reloadStart(): number {
  if (reloadedAt === null) {
    const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    reloadedAt = nav?.type === 'reload' ? performance.timeOrigin : 0;
  }
  return reloadedAt;
}

export function getCache<T>(key: string, ttlMs: number): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (Date.now() - entry.cachedAt > ttlMs || entry.cachedAt < reloadStart()) {
      sessionStorage.removeItem(key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

/**
 * Like `getCache`, but tells you *how old* the hit is.
 *
 * Stale-while-revalidate needs two thresholds, not one: a short "still fresh,
 * don't even ask the network" window and a much longer "show this immediately
 * while we check" window. A boolean hit cannot express that.
 */
export function getCacheEntry<T>(key: string, ttlMs: number): { data: T; ageMs: number } | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    const ageMs = Date.now() - entry.cachedAt;
    if (ageMs > ttlMs || entry.cachedAt < reloadStart()) {
      sessionStorage.removeItem(key);
      return null;
    }
    return { data: entry.data, ageMs };
  } catch {
    return null;
  }
}

export function setCache<T>(key: string, data: T): void {
  try {
    const entry: CacheEntry<T> = { data, cachedAt: Date.now() };
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // QuotaExceededError or unavailable — cache miss on next read is safe
  }
}

export function invalidateCache(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function invalidateCacheByPrefix(prefix: string): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(prefix)) keysToRemove.push(k);
    }
    for (const k of keysToRemove) sessionStorage.removeItem(k);
  } catch {
    // ignore
  }
}
