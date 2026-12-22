/**
 * The deployment now being served. Null means the server could not tell us,
 * which must never be read as "changed": that would reload in a loop. Throws
 * when offline.
 */
export async function fetchDeploymentId(): Promise<string | null> {
  const res = await fetch('/api/deployment', { cache: 'no-store' });
  if (!res.ok) return null;
  const data: unknown = await res.json();
  const id = data && typeof data === 'object' ? (data as { id?: unknown }).id : null;
  return typeof id === 'string' && id ? id : null;
}
