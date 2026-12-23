'use client';

import { useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthScreen } from '@/components/auth/AuthScreen';

function CallbackContent() {
  const searchParams = useSearchParams();

  useEffect(() => {
    const code = searchParams.get('code');
    const error = searchParams.get('error');

    if (error) {
      // Redirect back to Electron with error
      window.location.href = `bluu://callback?error=${encodeURIComponent(error)}`;
      return;
    }

    if (code) {
      // Redirect back to Electron with authorization code
      window.location.href = `bluu://callback?code=${encodeURIComponent(code)}`;
    } else {
      // No code or error - something went wrong
      window.location.href = `bluu://callback?error=no_code_received`;
    }
  }, [searchParams]);

  return (
    <AuthScreen
      showMark={false}
      title="Signed in"
      description="Returning you to the Bluu app. If nothing happens, you can close this window."
    />
  );
}

export default function CallbackPage() {
  return (
    <Suspense fallback={<AuthScreen showMark={false} title="Signing in…" />}>
      <CallbackContent />
    </Suspense>
  );
}
