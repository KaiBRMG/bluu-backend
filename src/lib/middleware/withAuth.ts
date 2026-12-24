import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase-admin';
import { getUserById } from '@/lib/services/userService';
import { holdsAnyPage, isAccessBlocked, isFreelancer } from '@/lib/userAccess';
import type { DecodedIdToken } from 'firebase-admin/auth';

/** What both overloads accept. `params` is typed by the overload the route matched. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AuthedHandler = (req: NextRequest, token: DecodedIdToken, params?: any) => Promise<NextResponse>;

/**
 * The refusal for a valid token that is not an active employee. Same body and
 * status as `/api/auth/exchange-code`'s, so neither path distinguishes "never
 * registered" from "deactivated" (no staff enumeration), and so the browser
 * login — whose `session-token` call lands here first — shows its "not in the
 * system" state.
 */
const NOT_STAFF = {
  error: 'Login blocked: your account is not in the system. Please contact your team leader.',
  code: 'USER_NOT_REGISTERED',
} as const;

export interface WithAuthOptions {
  /**
   * Freelancers on this route. Omit when the route checks a page permission
   * itself, or returns only the caller's own data. A route open to every
   * employee with no page check MUST set it: `'deny'`, or the pages of which a
   * freelancer needs to hold one. Employees are never affected.
   */
  freelancers?: 'deny' | readonly string[];
}

/**
 * Wraps a route handler with employee authentication.
 *
 * **A valid Firebase ID token is NOT proof of being an employee**, which is why
 * this does more than `verifyIdToken`. Three kinds of valid token exist in this
 * project that must never reach an employee route:
 *
 *  - **Telegram creator sessions** (`tg: true`) — creators are external parties
 *    and have their own guard, `withCreatorAuth`. Refused on the claim, before
 *    any read.
 *  - **Any Google account.** The browser login runs `signInWithPopup` before
 *    the allowlist is consulted, so Firebase Auth creates an account and issues
 *    a token for whoever signs in; the allowlist refusal comes after. That
 *    token is real and outlives the client-side sign-out.
 *  - **Offboarded employees.** Deactivation revokes refresh tokens, but an ID
 *    token already issued stays valid for up to an hour.
 *
 *  - **Freelancers past their end date** — refused from that exact moment, not
 *    from whenever the hourly cron deactivates them.
 *
 * All of them fail the same test (`isAccessBlocked`): there is no live `users` doc
 * behind the uid. `getUserById` is cached (60s per instance) and nearly every
 * route reads the caller's doc anyway, so this is usually a cache hit rather
 * than an extra Firestore read (rule 9). The admin deactivate path invalidates
 * that cache, so a refusal is immediate on the instance that handled it and
 * within 60s everywhere else.
 */
export function withAuth(
  handler: (req: NextRequest, token: DecodedIdToken) => Promise<NextResponse>,
  options?: WithAuthOptions,
): (req: NextRequest) => Promise<NextResponse>;

export function withAuth<TParams>(
  handler: (req: NextRequest, token: DecodedIdToken, params: Promise<TParams>) => Promise<NextResponse>,
  options?: WithAuthOptions,
): (req: NextRequest, context: { params: Promise<TParams> }) => Promise<NextResponse>;

export function withAuth(handler: AuthedHandler, options: WithAuthOptions = {}) {
  return async (req: NextRequest, context?: { params: unknown }) => {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Missing authorization token' }, { status: 401 });
    }

    const idToken = authHeader.slice(7);

    let token: DecodedIdToken;
    try {
      token = await adminAuth.verifyIdToken(idToken);
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/id-token-expired') {
        return NextResponse.json({ error: 'Session expired' }, { status: 401 });
      }
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    if (token.tg === true) {
      return NextResponse.json(NOT_STAFF, { status: 403 });
    }

    const user = await getUserById(token.uid);
    if (isAccessBlocked(user)) {
      return NextResponse.json(NOT_STAFF, { status: 403 });
    }

    const { freelancers } = options;
    if (freelancers && isFreelancer(user) && (freelancers === 'deny' || !holdsAnyPage(user, freelancers))) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    return context !== undefined
      ? handler(req, token, context.params)
      : handler(req, token);
  };
}
