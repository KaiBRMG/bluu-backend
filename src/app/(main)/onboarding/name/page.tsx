"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useUserData } from '@/hooks/useUserData';
import { MAX_DISPLAY_NAME_LENGTH } from '@/lib/userAccess';
import { cn } from '@/lib/utils';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';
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
      toast.error(err instanceof Error ? err.message : 'Couldn’t save your name. Please try again.');
      setSaving(false);
    }
  };

  return (
    // No identity strip: until they answer, the only name we hold is a stand-in
    // taken from their email address.
    <OnboardingCard path="/onboarding/name" identity="none">
      <h1 className="text-lg font-semibold text-white">What should we call you?</h1>
      <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-zinc-400">
        This is the name people at Bluu Rock will see. You can change it later in Settings.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6">
        {/* What everyone else will see — the avatar is seeded from the name being
            typed, exactly as it will be once saved (DESIGN.md, Avatar Seed Rule). */}
        <div
          className="mb-5 flex items-center gap-3 rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2.5"
          aria-hidden="true"
        >
          <Avatar className="size-9" style={{ background: getAvatarColor(seed) }}>
            <AvatarFallback style={{ background: getAvatarColor(seed), color: '#fff' }}>
              {getInitials(seed)}
            </AvatarFallback>
          </Avatar>
          <span className={cn('truncate text-sm font-medium', name.trim() ? 'text-white' : 'text-zinc-400')}>
            {name.trim() || 'Your name'}
          </span>
        </div>

        <Label htmlFor="display-name" className="mb-1.5 text-xs text-zinc-400">
          Display name
        </Label>
        <Input
          id="display-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          autoComplete="nickname"
          autoFocus
          disabled={saving}
        />
        <Button type="submit" disabled={saving || !name.trim()} className="mt-6 w-full">
          {saving ? 'Saving…' : 'Continue'}
        </Button>
        {user?.email && (
          <p className="mt-4 truncate text-center text-xs text-zinc-400">Signed in as {user.email}</p>
        )}
      </form>
    </OnboardingCard>
  );
}
