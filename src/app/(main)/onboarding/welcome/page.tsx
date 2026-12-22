"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { Button, Checkbox, Link, Skeleton, toast } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useUserData } from '@/hooks/useUserData';
import OnboardingCard, { useAvatarSeed, useFullName } from '../_components/OnboardingCard';

export default function WelcomePage() {
  const { user } = useAuth();
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);

  const name = useFullName();
  const seed = useAvatarSeed();
  const { userData } = useUserData();

  const handleNext = async () => {
    if (!accepted || !user || loading) return;
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/onboarding', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ hasAcceptedTerms: true }),
      });
      if (!res.ok) throw new Error('Failed to record your acceptance');
      router.push('/onboarding/permissions');
    } catch (err) {
      console.error('[WelcomePage] Failed to accept terms:', err);
      toast.danger("Couldn't save your acceptance. Check your connection and try again.");
      setLoading(false);
    }
  };

  return (
    // The header identity is suppressed: this step presents it itself, below
    // the heading, so there is never a second avatar on screen.
    <OnboardingCard
      path="/onboarding/welcome"
      identity="none"
      footer={
        <Button fullWidth onPress={handleNext} isDisabled={!accepted} isPending={loading}>
          {loading ? 'Saving…' : 'Next'}
        </Button>
      }
    >
      <h1 className="text-balance text-center text-lg font-semibold">Welcome to Bluu Backend</h1>

      <div className="mt-4 flex flex-col items-center gap-2">
        {/* Held as a skeleton until the doc arrives, or a placeholder identity flashes. */}
        {userData ? (
          <>
            <UserAvatar name={seed} photoURL={userData.photoURL} className="size-12" />
            <p className="text-sm font-medium">{name}</p>
          </>
        ) : (
          <>
            <Skeleton className="size-12 rounded-full" />
            <Skeleton className="h-4 w-32 rounded-md" />
          </>
        )}
      </div>

      <p className="mx-auto mt-6 max-w-[60ch] text-pretty text-center text-sm leading-relaxed text-muted">
        Bluu Backend is the internal management platform for Bluu Rock MGMT. Before you
        start, please review and accept the terms of use. Part B explains exactly what the
        app records while you are clocked in, and Part D is our privacy policy.
      </p>

      {/* The link sits outside the checkbox: inside its label a press would tick it. */}
      <div className="mt-6 flex flex-col items-center gap-3">
        <Checkbox isSelected={accepted} onChange={setAccepted}>
          <Checkbox.Content>
            <Checkbox.Control>
              <Checkbox.Indicator />
            </Checkbox.Control>
            I accept the terms of use and privacy policy
          </Checkbox.Content>
        </Checkbox>
        {/* Opens in the system browser: Electron's setWindowOpenHandler routes
            target=_blank through shell.openExternal. /terms is allowlisted in
            middleware.ts so it resolves outside the desktop app. */}
        <Link href="/terms" target="_blank" rel="noopener noreferrer" className="text-sm underline">
          Read the terms of use &amp; privacy policy
        </Link>
      </div>
    </OnboardingCard>
  );
}
