/**
 * A reload is not a crash — remember the session across it.
 *
 * Hydration resumes an open session only if the server doc's `lastUpdated` is
 * under 15 minutes old. That test exists for CRASH recovery, and it is wrong for
 * a page reload: the heartbeat runs every 15 minutes (the same number) and only
 * while `working`, so a reload during a break, an idle spell, a pause — or just
 * late in a heartbeat cycle — looked "stale". Hydration then committed the log
 * and left the user clocked out, with the timer not running and nobody told.
 * That is the "I was clocked in across a deployment and lost hours" report.
 *
 * Any page teardown while a session is open (the watchdog's rescue, Next's own
 * build-id hard-navigation, `DeploymentRefresher`) fires `pagehide`. We stamp
 * `sessionStorage` there — it survives a reload of the same window and is gone
 * after a quit, so it can never resurrect a session across an app restart (a
 * quit clocks out through `clockOutAndFlush` anyway). A crash fires no
 * `pagehide`, so the 15-minute rule still governs crashes.
 */

const KEY = 'bluu:session-reload-stamp';

/** A reload that takes longer than this is not a reload. */
export const RELOAD_RESUME_WINDOW_MS = 5 * 60 * 1000;

export function stampSessionReload(sessionId: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ sid: sessionId, at: Date.now() }));
  } catch {
    // Storage unavailable — falls back to the 15-minute freshness rule.
  }
}

/** One-shot: reads and clears the stamp. True iff it names this session and is recent. */
export function consumeSessionReloadStamp(sessionId: string): boolean {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return false;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as { sid?: unknown; at?: unknown };
    return (
      parsed.sid === sessionId &&
      typeof parsed.at === 'number' &&
      Date.now() - parsed.at >= 0 &&
      Date.now() - parsed.at < RELOAD_RESUME_WINDOW_MS
    );
  } catch {
    return false;
  }
}
