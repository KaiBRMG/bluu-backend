import { Alert, Button } from '@heroui/react';
import type { GoogleSignInError } from '@/hooks/useGoogleSignIn';

/** Google's four-colour "G" — brand artwork, not an icon from our set. */
export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

/** The refusal block shared by every employee sign-in surface. */
export function SignInErrorNotice({ error }: { error: GoogleSignInError }) {
  return (
    // HeroUI's Alert sets no role; this one appears after a click and must
    // be announced.
    <Alert status="danger" role="alert">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{error.blocked ? 'Login blocked' : 'Sign-in failed'}</Alert.Title>
        <Alert.Description>
          {error.blocked
            ? 'Your account is not in the system. Please contact your team leader to be added.'
            : error.message}
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

/**
 * "Sign in with Google", for the login and the terms-updated screen. Neutral,
 * not primary: the blue of Google's G disappears on the azure fill.
 */
export function GoogleSignInButton({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  return (
    <Button variant="tertiary" size="lg" fullWidth isPending={loading} onPress={onPress}>
      {!loading && <GoogleMark className="size-5!" />}
      {loading ? 'Signing in…' : 'Sign in with Google'}
    </Button>
  );
}
