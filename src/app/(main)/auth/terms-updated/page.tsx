"use client";

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/AuthProvider';
import { useGoogleSignIn } from '@/hooks/useGoogleSignIn';
import { GoogleMark, SignInErrorNotice } from '@/components/auth/SignInParts';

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
    <main
      className="flex min-h-screen items-center justify-center bg-background bg-cover bg-center bg-no-repeat px-4 py-10"
      style={{ backgroundImage: "url('/backgrounds/2_blur.png')" }}
    >
      <div className="w-full max-w-md rounded-xl border border-[#2a2a2a] bg-[#171717] px-8 pb-8 pt-10 sm:px-10">
        <img
          src="/logo/HQ2.webp"
          alt="Bluu Rock"
          width={1374}
          height={868}
          className="mx-auto h-11 w-auto"
        />

        <h1 className="mt-10 text-balance text-center text-2xl font-semibold leading-tight text-white">
          Our Terms of Use &amp; Privacy Policy have been updated
        </h1>

        <p className="mx-auto mt-4 max-w-[34ch] text-pretty text-center text-sm leading-relaxed text-zinc-400">
          You have been signed out. You weren&rsquo;t clocked in, so nothing was lost.
        </p>

        <a
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="mx-auto mt-6 flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-white underline decoration-zinc-600 underline-offset-4 outline-none transition-colors hover:decoration-white focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Read the updated terms
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>

        <div className="mt-12">
          {error && (
            <div className="mb-4">
              <SignInErrorNotice error={error} />
            </div>
          )}

          <Button size="lg" className="h-11 w-full gap-3 text-sm font-semibold" onClick={handleSignIn} disabled={loading}>
            {loading ? (
              <>
                <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
                Signing in&hellip;
              </>
            ) : (
              <>
                <GoogleMark className="size-5" />
                Sign in with Google
              </>
            )}
          </Button>

          <p className="mt-3 text-center text-xs text-zinc-400">
            Signing in means you agree to the updated terms.
          </p>
        </div>
      </div>
    </main>
  );
}
