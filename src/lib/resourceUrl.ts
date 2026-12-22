/**
 * The one rule for a resource's link, shared by the form, the row and the API
 * (client-safe: no server imports).
 *
 * A resource links to a web page, so only `http:` and `https:` are accepted.
 * A bare host (`docs.google.com/…`) is the common way people paste a link, so
 * it is given `https://` rather than refused — stored as typed, it would render
 * as a *relative* href and open a path inside this app.
 */

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:/i;

/**
 * The link to store or open, or `null` when `raw` is not a web address.
 * Callers treat an empty string as "no link" before calling this.
 */
export function normaliseResourceUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // `localhost:3000` would read as a scheme; anything with `//` after a scheme
  // is left for the parser to judge.
  const candidate = HAS_SCHEME.test(trimmed) && !/^[^:/]+:\d/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return candidate;
  } catch {
    return null;
  }
}

export const RESOURCE_URL_ERROR = 'Enter a web address, like https://docs.google.com/…';
