"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, Label, TextField, toast } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useUserData } from '@/hooks/useUserData';
import { MAX_DISPLAY_NAME_LENGTH } from '@/lib/userAccess';
import OnboardingCard from '../_components/OnboardingCard';
import { needsTrackingSetup } from '../steps';

/**
 * A freelancer's whole onboarding: what to call them.
 *
 * No terms checkbox — signing in already records acceptance, and the login
 * screen says so. Someone who clocks in carries on to the permission steps.
 */
export default function FreelancerNamePage() {
  const router = useRouter();
  const authFetch = useAuthFetch();
  const { user } = useAuth();
  const { userData } = useUserData();
  const [name, setName] = useState('');
  const seed = name.trim() || 'User';
  const [saving, setSaving] = useState(false);

  // Move on when the live user doc says so, not when the request returns: Home
  // would otherwise read the old flag and send them straight back here.
  const done = userData?.hasCompletedOnboarding === true;
  const next = needsTrackingSetup(userData) ? '/onboarding/permissions' : '/';
  useEffect(() => {
    if (done) router.replace(next);
  }, [done, next, router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) return;
    setSaving(true);
    try {
      await authFetch('/api/user/onboarding/freelancer', {
        method: 'POST',
        body: JSON.stringify({ displayName: name }),
      });
    } catch (err) {
      console.error('[FreelancerNamePage] Failed to save name:', err);
      toast.danger(err instanceof Error ? err.message : 'Couldn’t save your name. Please try again.');
      setSaving(false);
    }
  };

  return (
    // No identity strip: until they answer, the only name we hold is a stand-in
    // taken from their email address.
    <OnboardingCard
      path="/onboarding/name"
      identity="none"
      footer={
        <Button type="submit" form="onboarding-name" fullWidth isDisabled={!name.trim()} isPending={saving}>
          {saving ? 'Saving…' : 'Continue'}
        </Button>
      }
    >
      <h1 className="text-lg font-semibold">What should we call you?</h1>
      <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-muted">
        This is the name people at Bluu Rock will see. You can change it later in Settings.
      </p>

      <form id="onboarding-name" onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {/* What everyone else will see: the avatar is seeded from the name being
            typed, exactly as it will be once saved (the avatar seed rule). */}
        <div className="flex items-center gap-3" aria-hidden="true">
          <UserAvatar name={seed} />
          <span className={`truncate text-sm font-medium ${name.trim() ? '' : 'text-muted'}`}>
            {name.trim() || 'Your name'}
          </span>
        </div>

        {/* Read-only while saving, not disabled: the field holds focus. */}
        <TextField
          fullWidth
          autoFocus
          value={name}
          onChange={setName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          autoComplete="nickname"
          isReadOnly={saving}
        >
          <Label>Display name</Label>
          <Input />
        </TextField>
        {user?.email && <p className="truncate text-center text-xs text-muted">Signed in as {user.email}</p>}
      </form>
    </OnboardingCard>
  );
}
