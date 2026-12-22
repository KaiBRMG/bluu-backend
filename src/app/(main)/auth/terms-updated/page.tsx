"use client";

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { Link } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { useGoogleSignIn } from '@/hooks/useGoogleSignIn';
import { AuthCard } from '@/components/auth/AuthCard';
import { GoogleSignInButton, SignInErrorNotice } from '@/components/auth/SignInParts';

/**
 * Where `TermsUpdateSignOut` lands a user it has signed out because the Terms of
 * Use were updated. The user is signed out already, so this is a sign-in screen
 * in its own right: the notice is the headline and "Sign in with Google" goes
 * straight to Google — no detour through the generic Login card. Signing in is
 * their acceptance of the new text (every login stamps `acceptedTermsVersion`),
 * which the line under the button says in as many words.
 *
 * It lives under `/auth/*`, which `AuthWrapper` renders without a session and
 * without `Login`, so this page is the only consumer of the Electron OAuth
 * listeners while it is open.
 */
export default function TermsUpdatedPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { loading, error, signIn } = useGoogleSignIn();

  // `/auth/*` does not redirect a signed-in user anywhere, so this page does it
  // once the sign-in it started lands. Gated on the click, not on `user` alone:
  // TermsUpdateSignOut routes here right after `signOut()`, and a render that
  // still sees the outgoing user must not bounce straight back into the app.
  const startedRef = useRef(false);
  useEffect(() => {
    if (user && startedRef.current) router.replace('/');
  }, [user, router]);

  const handleSignIn = () => {
    startedRef.current = true;
    void signIn();
  };

  return (
    <AuthCard
      title="Our Terms of Use & Privacy Policy have been updated"
      description="You have been signed out. You weren’t clocked in, so nothing was lost."
    >
      <Link href="/terms" target="_blank" rel="noopener noreferrer" className="mx-auto mb-4 text-sm">
        Read the updated terms
        <ArrowUpRight className="size-4" aria-hidden="true" />
      </Link>
      {error && <SignInErrorNotice error={error} />}
      <GoogleSignInButton loading={loading} onPress={handleSignIn} />
      <p className="text-center text-xs text-muted">Signing in means you agree to the updated terms.</p>
    </AuthCard>
  );
}
