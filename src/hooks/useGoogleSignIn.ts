"use client";

import { useCallback, useEffect, useState } from 'react';
import { signInWithPopup, signInWithCustomToken } from 'firebase/auth';
import { auth, googleProvider } from '../firebase-config';
import { getDeviceId, getDeviceLabel } from '@/lib/deviceId';

/**
 * The refusal a user sees when Google authenticated them fine but they are not
 * in the `users` collection — the normal case for someone whose admin hasn't
 * registered them yet. It is deliberately actionable ("contact your team
 * leader") rather than diagnostic: the server does not tell us, and must not
 * tell us, whether the address is unknown or the account was deactivated.
 */
const NOT_REGISTERED_CODE = 'USER_NOT_REGISTERED';

export interface GoogleSignInError {
  message: string;
  /** Google was fine; the address is simply not on the allowlist. */
  blocked: boolean;
}

/**
 * The one employee sign-in: Electron hands off to the system browser and gets a
 * code back over the `bluu://callback` deep link; a plain browser uses the
 * Firebase popup. Both end the same way — a server-stamped session — and both
 * stamp the accepted terms version (rule: a new login path must).
 *
 * Shared by `Login` and the terms-updated page so there is exactly one copy of
 * the exchange. **Never mount two consumers at once:** the Electron listeners
 * are `removeAllListeners` on the `oauth-callback` channel (the email-migration
 * dialog has the same constraint). `AuthWrapper` renders `Login` only without a
 * session and never on `/auth/*`, which is what keeps them apart.
 */
export function useGoogleSignIn() {
  const [isElectron] = useState(
    () => typeof window !== 'undefined' && !!window.electronAPI?.isElectron,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<GoogleSignInError | null>(null);

  useEffect(() => {
    if (!isElectron || !window.electronAPI) return;

    // Set up OAuth callback listeners for Electron
    window.electronAPI.auth.onOAuthCallback(async (code: string) => {
      try {
        setLoading(true);
        setError(null);

        // Exchange code for Firebase custom token
        const response = await fetch('/api/auth/exchange-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // The device id binds this installation to the account, so session
          // enforcement is per-device rather than one-session-per-user. Null
          // when storage is blocked — the server then falls back to the legacy
          // single token, exactly as before.
          body: JSON.stringify({
            code,
            deviceId: getDeviceId(),
            deviceLabel: getDeviceLabel(),
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          setError({
            message: data.error || 'Failed to authenticate',
            blocked: data.code === NOT_REGISTERED_CODE,
          });
          setLoading(false);
          return;
        }

        // The session token must be written BEFORE signing in.
        // `signInWithCustomToken` triggers onAuthStateChanged, and the users/{uid}
        // snapshot that follows reads it immediately: that snapshot compares the
        // doc's freshly rotated token against localStorage. Writing it afterwards
        // meant the first snapshot of
        // any *second* login compared the new token to the previous one, flagged
        // the session as displaced, and left `userData` null permanently — the
        // doc never changes again, so no later snapshot ever corrects it.
        if (data.sessionToken) {
          localStorage.setItem('sessionToken', data.sessionToken);
        }
        // AuthProvider will check isActive before setting user
        await signInWithCustomToken(auth, data.customToken);

        setLoading(false);
      } catch (err: unknown) {
        console.error('OAuth callback error:', err);
        setError({
          message: err instanceof Error ? err.message : 'Login failed. Please try again.',
          blocked: false,
        });
        setLoading(false);
      }
    });

    window.electronAPI.auth.onOAuthError((oauthError: string) => {
      console.error('OAuth error:', oauthError);
      setError({ message: `Login failed: ${oauthError}`, blocked: false });
      setLoading(false);
    });

    return () => {
      window.electronAPI?.auth.removeOAuthListeners();
    };
  }, [isElectron]);

  const signInElectron = useCallback(async () => {
    if (!window.electronAPI) return;

    try {
      setLoading(true);
      setError(null);
      await window.electronAPI.auth.startGoogleOAuth();
      // OAuth flow continues in the callback listener
    } catch (err) {
      console.error('Login error:', err);
      setError({ message: 'Login failed. Please try again.', blocked: false });
      setLoading(false);
    }
  }, []);

  const signInBrowser = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await signInWithPopup(auth, googleProvider);

      // No domain check here any more — staff sign in with personal Google
      // accounts, so the only meaningful test is whether an admin registered
      // them. `session-token` performs it; a 403 means they are not in the
      // system, and the half-established Firebase session must be torn down.
      const idToken = await result.user.getIdToken();
      const res = await fetch('/api/auth/session-token', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ deviceId: getDeviceId(), deviceLabel: getDeviceLabel() }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        await auth.signOut();
        setError({
          message: data.error || 'Login failed. Please try again.',
          blocked: data.code === NOT_REGISTERED_CODE,
        });
        setLoading(false);
        return;
      }

      const data = await res.json();
      localStorage.setItem('sessionToken', data.sessionToken);

      // AuthProvider will check isActive before setting user
      setLoading(false);
    } catch (err) {
      console.error('Login error:', err);
      setError({ message: 'Login failed. Please try again.', blocked: false });
      setLoading(false);
    }
  }, []);

  return {
    isElectron,
    loading,
    error,
    signIn: isElectron ? signInElectron : signInBrowser,
  };
}
