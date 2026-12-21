"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { useUserData } from '@/hooks/useUserData';
import { isFreelancer } from '@/lib/userAccess';
import OnboardingCard from '../../_components/OnboardingCard';

export default function NotificationsPermissionPage() {
  const router = useRouter();
  const [platform, setPlatform] = useState<string>('');
  const [prompted, setPrompted] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const { user } = useAuth();
  const { userData } = useUserData();

  // The last step for a freelancer. Leave only once the live user doc agrees, or
  // the guard would read the old flag and send them straight back.
  const freelancer = isFreelancer(userData);
  const setupDone = freelancer && userData?.hasCompletedTrackingSetup === true;
  useEffect(() => {
    if (setupDone) router.replace('/');
  }, [setupDone, router]);

  const goNext = async () => {
    if (!freelancer) {
      router.push('/onboarding/profile');
      return;
    }
    if (!user || finishing) return;
    setFinishing(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ hasCompletedTrackingSetup: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      console.error('[NotificationsPermissionPage] Could not finish setup:', err);
      toast.error("Couldn't finish setup. Check your connection and try again.");
      setFinishing(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      if (typeof window !== 'undefined' && window.electronAPI?.app) {
        const p = await window.electronAPI.app.getPlatform();
        setPlatform(p);
      }
    };
    init();
  }, []);

  const handleRequestAccess = async () => {
    try {
      if (typeof window !== 'undefined' && window.electronAPI?.permissions) {
        await window.electronAPI.permissions.requestNotification();
      }
    } catch (err) {
      // A refused or unsupported notification must not strand the user on a
      // disabled button — the grant isn't verified here in any case.
      console.warn('[NotificationsPermissionPage] Prompt failed (continuing):', err);
    } finally {
      setPrompted(true);
    }
  };

  const isMac = platform === 'darwin';

  const instructions = isMac
    ? 'Allow notifications when the system prompt appears, or enable them in System Settings → Notifications → Bluu Backend.'
    : 'Allow notifications when the system prompt appears.';

  return (
    <OnboardingCard path="/onboarding/permission/notifications">
      <div className="flex items-center gap-2.5">
        <Megaphone className="shrink-0 text-zinc-400" size={18} aria-hidden="true" />
        <h1 className="text-lg font-semibold text-white">Notifications</h1>
      </div>

      <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-zinc-400">{instructions}</p>

      <Button variant="secondary" onClick={handleRequestAccess} className="mt-6 w-full">
        Prompt notification
      </Button>

      <p className="mt-2.5 text-xs text-zinc-400" aria-live="polite">
        {prompted
          ? 'Once you have enabled it, continue.'
          : 'Prompt for access to continue.'}
      </p>

      <div className="mt-6 flex gap-3">
        <Button
          variant="ghost"
          onClick={() => router.push('/onboarding/permission/screen')}
          className="text-zinc-400"
        >
          Back
        </Button>
        <Button
          onClick={goNext}
          disabled={!prompted || finishing}
          className="flex-1"
        >
          {freelancer ? (finishing ? 'Finishing…' : 'Finish') : 'Next'}
        </Button>
      </div>
    </OnboardingCard>
  );
}
