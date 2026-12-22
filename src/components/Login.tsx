"use client";

import { Link } from '@heroui/react';
import { useGoogleSignIn } from '@/hooks/useGoogleSignIn';
import { AuthCard } from '@/components/auth/AuthCard';
import { GoogleSignInButton, SignInErrorNotice } from '@/components/auth/SignInParts';

/** The sign-in screen `AuthWrapper` renders when there is no session. */
function Login() {
  const { loading, error, signIn } = useGoogleSignIn();

  return (
    <AuthCard description="Sign in to access your workspace.">
      {error && <SignInErrorNotice error={error} />}
      <GoogleSignInButton loading={loading} onPress={signIn} />
      <p className="text-center text-xs text-muted">
        By signing in you agree to our{' '}
        <Link href="/terms" target="_blank" rel="noopener noreferrer" className="text-xs">
          Terms of Use &amp; Privacy Policy
        </Link>
      </p>
    </AuthCard>
  );
}

export default Login;
