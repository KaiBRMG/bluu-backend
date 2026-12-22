"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Link } from '@heroui/react';
import OnboardingCard from '../../_components/OnboardingCard';
import {
  claimOnboardingTccReset,
  hasPromptedScreenCapture,
  markScreenCapturePrompted,
} from '../../resume';

export default function ScreenPermissionPage() {
  const router = useRouter();
  const [platform, setPlatform] = useState<string>('');
  const [prompted, setPrompted] = useState(false);

  useEffect(() => {
    const init = async () => {
      if (typeof window !== 'undefined' && window.electronAPI?.app) {
        const p = await window.electronAPI.app.getPlatform();
        setPlatform(p);

        // Coming back to this step after a relaunch (macOS's "Quit & Reopen"
        // once Screen Recording is granted) must not re-lock Next: the prompt
        // already ran on this machine.
        if (hasPromptedScreenCapture()) setPrompted(true);

        // TEMPORARY (see CLAUDE.md): on macOS, clear any stale ScreenCapture TCC
        // record (left by pre-signing builds) BEFORE the user grants in this
        // step, so the permission they set registers against the signed identity
        // and actually sticks. No-op on a clean machine. Feature-detected.
        //
        // ONCE PER MACHINE, claimed in localStorage before it runs. The native
        // handler has no marker, so this used to fire on every mount — and the
        // relaunch after granting lands the user right back here, where the
        // reset wiped the grant they had just made (the app vanished from the
        // Screen Recording list and Next re-locked: an endless loop).
        if (p === 'darwin' && claimOnboardingTccReset()) {
          window.electronAPI.permissions?.resetScreenCapture?.().catch(() => {});
        }
      }
    };
    init();
  }, []);

  const handleRequestAccess = async () => {
    try {
      if (typeof window !== 'undefined' && window.electronAPI) {
        // On macOS, trigger an actual capture first: this fires the native "would
        // like to record" prompt AND registers the app in the Screen Recording
        // list (an app only appears there once it has attempted a capture). That
        // matters especially right after the onboarding TCC reset above, which
        // clears the record. Older pre-signing builds just opened System Settings
        // because an unsigned app couldn't hold a durable grant anyway.
        if (platform === 'darwin') {
          await window.electronAPI.timeTracking?.captureScreenshot?.();
        }
        await window.electronAPI.permissions?.requestScreenAccess?.();
      }
    } catch (err) {
      // Expected on macOS: the capture above is *meant* to fail before the grant
      // exists — that failure is what raises the prompt. Never block on it, or
      // the user is stranded on a disabled button with nothing explaining why.
      console.warn('[ScreenPermissionPage] Permission prompt failed (continuing):', err);
    } finally {
      markScreenCapturePrompted();
      setPrompted(true);
    }
  };

  const goNext = () => router.push('/onboarding/permission/notifications');

  const isMac = platform === 'darwin';

  const instructions = isMac
    ? 'Click the button below, or open System Settings → Privacy & Security → Screen Recording → enable it for Bluu Backend. You may need to restart the app after granting it.'
    : 'Allow screen recording when the system prompt appears.';

  return (
    <OnboardingCard
      path="/onboarding/permission/screen"
      footer={
        <div className="flex justify-between gap-3">
          <Button variant="tertiary" onPress={() => router.push('/onboarding/permissions')}>
            Back
          </Button>
          <Button onPress={goNext} isDisabled={!prompted}>
            Next
          </Button>
        </div>
      }
    >
      <h1 className="text-lg font-semibold">Allow screen capture</h1>
      <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-muted">{instructions}</p>

      {/* The one place the user is asked for this permission, so it is also the
          place we say plainly what it is for. Keep it true to Part B, clause 11. */}
      <Alert className="mt-4 shrink-0">
        <Alert.Content>
          <Alert.Title>When your screen is captured</Alert.Title>
          <Alert.Description>
            <ul className="mt-1 flex flex-col gap-1">
              <li>Only while you are clocked in and working. Never at any other time.</li>
              <li>Only to check that work is done as your agreement requires.</li>
              <li>Nothing else from your screen is collected.</li>
            </ul>
            <Link href="/terms#part-b" target="_blank" rel="noopener noreferrer" className="mt-2 text-xs underline">
              Read the full terms
            </Link>
          </Alert.Description>
        </Alert.Content>
      </Alert>

      <Button variant="secondary" onPress={handleRequestAccess} className="mt-5 shrink-0 self-start">
        Prompt screen capture
      </Button>
      <p className="mt-2 text-xs text-muted" aria-live="polite">
        {prompted ? 'Once you have enabled it, continue.' : 'Prompt for access to continue.'}
      </p>

      {/* Escape hatch: the grant is never verified anyway, and a machine where
          the prompt misbehaves must not strand the user on a locked Next. */}
      <Button variant="ghost" size="sm" onPress={goNext} className="mt-3 shrink-0 self-start text-muted">
        Having issues? Skip this step
      </Button>
    </OnboardingCard>
  );
}
