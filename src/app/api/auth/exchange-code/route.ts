import { NextRequest, NextResponse, after } from 'next/server';
import { google } from 'googleapis';
import { adminAuth } from '@/lib/firebase-admin';
import {
  recordSuccessfulLogin,
  getUserById,
  findUserUidByEmail,
} from '@/lib/services/userService';
import { normalizeEmail } from '@/lib/authEmail';
import { isAccessBlocked } from '@/lib/userAccess';
import { isValidDeviceId, registerSession } from '@/lib/services/sessionService';
import { greetingName, loginAlertEmail } from '@/lib/email/templates';
import { sendAccountEmail } from '@/lib/email/accountEmails';

const oauth2Client = new google.auth.OAuth2(
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.NEXT_PUBLIC_REDIRECT_URI || 'http://localhost:3000/auth/callback'
);

/**
 * The single message shown for every "you may not come in" outcome: unknown
 * address, deactivated account, archived account, past end date. **Deliberately
 * identical in every case** — a distinguishable response would let anyone with a Google
 * account enumerate who works here and who has been let go.
 */
const ACCESS_DENIED = {
  error: 'Login blocked: your account is not in the system. Please contact your team leader.',
  code: 'USER_NOT_REGISTERED',
} as const;

/**
 * Throttle per normalised email. Since the `@bluurock.com` domain check was
 * replaced by the allowlist, this endpoint is reachable by anyone on earth with
 * a Google account, and each call costs a Google token exchange plus a Firestore
 * lookup. In-process only, so it is per-serverless-instance and best-effort —
 * enough to blunt a naive loop, not a substitute for edge rate limiting.
 */
const ATTEMPT_WINDOW_MS = 60_000;
const MAX_ATTEMPTS_PER_WINDOW = 10;
const attempts = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const record = attempts.get(key);

  if (!record || now > record.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
    // Opportunistic sweep so the map can't grow without bound on a warm instance.
    if (attempts.size > 500) {
      for (const [k, v] of attempts) if (now > v.resetAt) attempts.delete(k);
    }
    return false;
  }

  record.count += 1;
  return record.count > MAX_ATTEMPTS_PER_WINDOW;
}

/**
 * Where the sign-in came from, per Vercel's edge headers. Approximate by nature
 * (a VPN lies) and absent off-platform — the email omits what is missing.
 */
function requestOrigin(request: NextRequest): { location: string | null; ip: string | null } {
  const h = request.headers;
  const decode = (v: string | null) => {
    if (!v) return '';
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  const location = [decode(h.get('x-vercel-ip-city')), h.get('x-vercel-ip-country-region'), h.get('x-vercel-ip-country')]
    .filter(Boolean)
    .join(', ');
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip');
  return { location: location || null, ip: ip || null };
}

/**
 * POST /api/auth/exchange-code
 *
 * Exchanges a Google OAuth code for a Firebase custom token.
 *
 * **Google authenticates; Firestore authorises.** Google only proves the caller
 * owns an address. Whether that address may enter — and which uid it enters as —
 * comes solely from the `users` collection, which an admin populates ahead of
 * time through the Employee Registry. This route therefore NEVER creates a user
 * document and never provisions an Auth account for an unknown address; an
 * unrecognised email is refused outright.
 *
 * (Before the personal-email migration this gate was `email.endsWith('@bluurock.com')`
 * plus auto-provisioning. With staff on personal Google accounts that test is
 * meaningless, and auto-provisioning would hand an account to any Gmail user.)
 */
export async function POST(request: NextRequest) {
  try {
    const { code, deviceId, deviceLabel } = await request.json();

    if (!code) {
      return NextResponse.json(
        { error: 'Authorization code is required' },
        { status: 400 }
      );
    }

    // Decode the authorization code (it comes URL-encoded from the deep link)
    const decodedCode = decodeURIComponent(code);

    // Exchange authorization code for tokens
    const { tokens } = await oauth2Client.getToken(decodedCode);
    oauth2Client.setCredentials(tokens);

    // Get user info from Google
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const { data: userInfo } = await oauth2.userinfo.get();

    if (!userInfo.email) {
      return NextResponse.json(
        { error: 'Unable to retrieve user email' },
        { status: 400 }
      );
    }

    // An unverified address proves nothing about who owns it, and the address is
    // now the authorisation key. Normal Google accounts are always verified.
    if (userInfo.verified_email === false) {
      console.warn('[exchange-code] rejected unverified Google email');
      return NextResponse.json(ACCESS_DENIED, { status: 403 });
    }

    const email = userInfo.email;
    const key = normalizeEmail(email);
    if (!key) {
      return NextResponse.json(ACCESS_DENIED, { status: 403 });
    }

    if (isRateLimited(key)) {
      return NextResponse.json(
        { error: 'Too many sign-in attempts. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    // ─── The allowlist gate ─────────────────────────────────────────────
    const uid = await findUserUidByEmail(email);
    if (!uid) {
      console.log(`[exchange-code] rejected unregistered email: ${key}`);
      return NextResponse.json(ACCESS_DENIED, { status: 403 });
    }

    const userDoc = await getUserById(uid);
    if (isAccessBlocked(userDoc)) {
      console.log(`[exchange-code] rejected inactive/archived/expired user: ${uid}`);
      return NextResponse.json(ACCESS_DENIED, { status: 403 });
    }

    // ─── Reconcile the Auth account ─────────────────────────────────────
    // The users doc is the source of truth for identity; the Auth account is
    // downstream of it. Two states to repair, both harmless if they never occur:
    //  • account missing — the doc outlived it (an Auth-console deletion that
    //    skipped the app's cascade). Recreate under the SAME uid so all existing
    //    data reattaches instead of stranding the user.
    //  • email stale — a migration whose Firestore half committed and whose Auth
    //    half failed (see migration.md §2.5). Login already works because we key
    //    off the doc; this is the repair pass that closes the gap.
    try {
      const authUser = await adminAuth.getUser(uid);
      if (normalizeEmail(authUser.email) !== key) {
        await adminAuth
          .updateUser(uid, { email })
          .catch((err) => console.error('[exchange-code] Auth email reconcile failed:', err));
      }
      // Offboarding disables the Auth account; a restore re-enables it, but that
      // step is best-effort. The doc (checked above) is the authority, so an
      // active user whose account is still disabled is repaired here rather
      // than failing at signInWithCustomToken.
      if (authUser.disabled) {
        await adminAuth.updateUser(uid, { disabled: false });
      }
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === 'auth/user-not-found') {
        await adminAuth.createUser({
          uid,
          email,
          displayName: userInfo.name || undefined,
          emailVerified: userInfo.verified_email || false,
        });
      } else {
        throw error;
      }
    }

    // This route is only ever reached from the Electron shell, so the login is
    // a desktop one by definition — which is what makes it exclusive against
    // other desktop sessions and what rotates the legacy `sessionToken`.
    const sessionToken = await recordSuccessfulLogin({
      uid,
      email,
      googleSub: userInfo.id ?? null,
      kind: 'desktop',
    });

    // Bind this installation to the user. A bundle predating device identity
    // sends no id; it simply gets no entry and keeps running on the legacy
    // token, which is exactly the intended fallback. A registration failure must
    // not fail an otherwise-valid login, so it is logged and swallowed.
    let deviceToken = sessionToken;
    if (isValidDeviceId(deviceId)) {
      try {
        const registered = await registerSession({
          uid,
          deviceId,
          kind: 'desktop',
          label: typeof deviceLabel === 'string' ? deviceLabel : undefined,
          legacyToken: sessionToken,
        });
        deviceToken = registered.token;
      } catch (err) {
        console.error('[exchange-code] device session registration failed:', err);
      }
    }

    // Read AFTER recordSuccessfulLogin, which invalidates the cache — groups may
    // have changed since the read above.
    const freshDoc = await getUserById(uid);
    const isAdmin = Array.isArray(freshDoc?.groups) && freshDoc.groups.includes('admin');

    // Set Custom JWT Claim so Firestore rules can check request.auth.token.admin
    // without a billable Firestore read on every rule evaluation.
    await adminAuth.setCustomUserClaims(uid, { admin: isAdmin });

    const customToken = await adminAuth.createCustomToken(uid, { admin: isAdmin });

    // Tell the account owner, at the address they just signed in with, so a
    // sign-in they did not make is noticed. After the response — it must never
    // slow or fail the login.
    const origin = requestOrigin(request);
    const device = typeof deviceLabel === 'string' && deviceLabel.trim() ? deviceLabel.trim().slice(0, 80) : null;
    const signedInAt = new Date();
    after(() =>
      sendAccountEmail(
        email,
        loginAlertEmail({
          firstName: greetingName(freshDoc?.firstName ?? freshDoc?.displayName ?? userInfo.name ?? null),
          at: signedInAt,
          timezone: freshDoc?.timezone ?? null,
          device,
          ...origin,
        }),
        'login_alert',
      ),
    );

    return NextResponse.json({
      customToken,
      // Desktop registration reuses the rotated legacy token, so these are the
      // same value today. Returned as one field the client stores verbatim, so
      // the two can diverge later without another client change.
      sessionToken: deviceToken,
      user: {
        email,
        name: userInfo.name,
      },
    });
  } catch (error: unknown) {
    console.error('[exchange-code] error:', error);
    return NextResponse.json(
      { error: 'Failed to exchange authorization code' },
      { status: 500 }
    );
  }
}
