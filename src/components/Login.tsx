"use client";

import { useGoogleSignIn } from '@/hooks/useGoogleSignIn';
import { GoogleMark, SignInErrorNotice } from '@/components/auth/SignInParts';

function Login() {
  const { loading, error, signIn } = useGoogleSignIn();

  return (
    <div
      className="flex items-center justify-center min-h-screen bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/backgrounds/2_blur.png')" }}
    >
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-12 max-w-md w-full">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <img
              src="/logo/bluu_long.svg"
              alt="Bluu"
              className="h-12 w-auto"
            />
          </div>
          <p className="text-zinc-400">Sign in to access your workspace</p>
        </div>

        {error && (
          <div className="mb-5">
            <SignInErrorNotice error={error} />
          </div>
        )}

        <button
          onClick={signIn}
          disabled={loading}
          className="w-full bg-white text-black font-semibold py-3 px-6 rounded-lg hover:bg-zinc-200 transition-colors flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" />
              Signing in...
            </>
          ) : (
            <>
              <GoogleMark className="w-5 h-5" />
              Sign in with Google
            </>
          )}
        </button>

        <p className="mt-4 text-center text-xs text-zinc-500">
          By signing in you agree to our{' '}
          <a
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-300"
          >
            Terms of Use &amp; Privacy Policy
          </a>
        </p>
      </div>
    </div>
  );
}

export default Login;
