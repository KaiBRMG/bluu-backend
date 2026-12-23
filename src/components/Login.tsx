"use client";

import { Link } from '@heroui/react';
import { useGoogleSignIn } from '@/hooks/useGoogleSignIn';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { GoogleSignInButton, SignInErrorNotice } from '@/components/auth/SignInParts';

/** The sign-in screen `AuthWrapper` renders when there is no session. */
function Login() {
  const { loading, error, signIn } = useGoogleSignIn();

  return (
    <AuthScreen title="Sign in to your workspace">
      {error && <SignInErrorNotice error={error} />}
      <GoogleSignInButton loading={loading} onPress={signIn} />
      <p className="text-xs text-muted">
        By signing in you agree to our{' '}
        <Link href="/terms" target="_blank" rel="noopener noreferrer" className="text-xs">
          Terms of Use &amp; Privacy Policy
        </Link>
      </p>
    </AuthScreen>
  );
}

export default Login;
