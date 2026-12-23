import type { GoLoginSession } from '@/types/electron';

/** Why a session failed, in words. The list's rows and the launch toasts share it. */
export const SESSION_ERRORS: Record<string, string> = {
  forbidden: 'You do not have access to GoLogin.',
  // The failure this whole subsystem is built to survive. GoLogin rejects a
  // token outright on 401 and *revokes* it on a rate-limit breach, so both land
  // here and both have the same remedy: a new key. This string is the fallback
  // for places that only show a line; the list renders a whole screen for it,
  // because "Retry" is the one action that cannot possibly work.
  'invalid-token':
    'GoLogin is no longer accepting your API token. Create a new one in GoLogin and paste it in again.',
  unauthenticated: 'Your session expired. Sign in again from the main Bluu window.',
  'not-configured': 'GoLogin is not configured on the server.',
  'not-linked': 'Add your GoLogin API key before launching a profile.',
  // The named-holder version of this is built at the call site, where the name
  // is available; this is the fallback for a claim whose holder is unknown.
  'in-use': 'Someone else has this profile open. It frees up when they close it.',
  'lock-failed': 'Could not check whether anyone else has this profile open. Try again.',
  timeout:
    'The browser did not start in time. The first launch downloads it — try again, it resumes where it left off.',
  'too-many-sessions': 'Too many profiles are already running. Stop one and try again.',
  'invalid-profile': 'That profile id is not valid.',
  // The most common launch failure by far, and the one cause known for certain
  // (the SDK tests the proxy before spawning anything). Says what failed and
  // what it usually means; *who* fixes it is said on the row, which knows the
  // reader's role.
  'proxy-error':
    "The proxy isn't responding, so the profile couldn't start. It may be offline, or its address or login may be wrong.",
  'launch-failed': 'GoLogin could not start this profile.',
  'stop-failed': 'The browser did not close cleanly. Close its window by hand.',
  unsupported: 'This version of the desktop app cannot launch profiles. Update Bluu and try again.',
  default: 'Something went wrong with this session.',
};

export function sessionErrorMessage(code?: string | null): string {
  return (code && SESSION_ERRORS[code]) || SESSION_ERRORS.default;
}

export function isLive(session?: GoLoginSession): boolean {
  return session?.status === 'running' || session?.status === 'starting';
}
