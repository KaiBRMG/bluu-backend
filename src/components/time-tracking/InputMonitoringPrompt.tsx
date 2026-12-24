'use client';

import { useCallback, useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { Button } from '@heroui/react';
import { CornerCard } from '@/components/CornerCard';
import { useUserData } from '@/hooks/useUserData';
import { useTimeTrackingContext } from '@/contexts/TimeTrackingContext';
import type { InputPermission } from '@/lib/inputQuality';
import { useTabShared } from '@/lib/tabShared';

type Status = { supported: boolean; status: InputPermission; needsRestart: boolean };

const DISMISS_KEY = 'bluu_input_monitoring_prompt_dismissed';
const RECHECK_MS = 60_000;

function dismissedThisSession(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * "Allow Input Monitoring" — macOS only, and only for users whose time-tracking
 * settings turn on input monitoring (`users/{uid}.inputMonitoring`, resolved
 * org → group → user, so it arrives live).
 *
 * The permission is what lets the desktop app see *which kind* of key was
 * pressed (typing / modifier / filler) and exact timings. Without it the app
 * still runs, on a coarser fallback — so this asks, it never blocks.
 *
 * A top-right prompt card, not a modal (DESIGN.md §5, The Corner Rule): it
 * waits for an answer without stealing focus from a shift. "Not now" holds for
 * this app session; it asks again next launch. Three states, because macOS
 * gives three different answers:
 *   - never asked   → "Allow" shows the OS prompt (once, ever);
 *   - refused       → only System Settings can change it, so that is the button;
 *   - granted, but no event tap yet → macOS applies a new grant on relaunch,
 *     offered only while clocked out so it can never end a shift.
 */
export default function InputMonitoringPrompt() {
  const { userData } = useUserData();
  const { displayState } = useTimeTrackingContext();
  const [status, setStatus] = useState<Status | null>(null);
  const [dismissed, setDismissed] = useTabShared('input-monitoring-dismissed', dismissedThisSession);
  const [busy, setBusy] = useState(false);
  const enabled = userData?.inputMonitoring === true;

  const refresh = useCallback(async () => {
    const api = window.electronAPI?.permissions;
    if (!api?.inputMonitoringStatus) return;
    try {
      setStatus(await api.inputMonitoringStatus());
    } catch {
      // An IPC failure is not a reason to nag — stay hidden.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    // The grant happens in System Settings, outside the app: re-read on return.
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => void refresh(), RECHECK_MS);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  }, [enabled, refresh]);

  if (!enabled || dismissed || !status?.supported) return null;
  const needsGrant = status.status !== 'granted';
  if (!needsGrant && !status.needsRestart) return null;

  const clockedOut = displayState === 'clocked-out';
  const api = window.electronAPI?.permissions;

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Private storage blocked — dismiss for this render tree only.
    }
    setDismissed(true);
  };

  const act = async () => {
    setBusy(true);
    try {
      if (needsGrant) await api?.requestInputMonitoring?.();
      else if (clockedOut) await api?.relaunchApp?.();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const title = needsGrant ? 'Allow Input Monitoring for Bluu' : 'Restart Bluu to finish';
  const description = needsGrant
    ? status.status === 'not-determined'
      ? 'Time tracking checks your typing rhythm — when keys are pressed and what kind of key, never what you type. macOS will ask once.'
      : 'Time tracking checks your typing rhythm — when keys are pressed and what kind of key, never what you type. Turn on Bluu Backend under Privacy & Security → Input Monitoring.'
    : clockedOut
      ? 'Input Monitoring is allowed. macOS applies it after Bluu restarts — this takes a few seconds.'
      : 'Input Monitoring is allowed. macOS applies it after Bluu restarts — you can restart once you have clocked out.';
  const action = needsGrant ? (status.status === 'not-determined' ? 'Allow' : 'Open System Settings') : 'Restart Bluu';

  return (
    <CornerCard
      icon={Keyboard}
      title={title}
      onDismiss={dismiss}
      actions={
        <>
          <Button variant="tertiary" onPress={dismiss}>Not now</Button>
          {(needsGrant || clockedOut) && (
            <Button isPending={busy} onPress={() => void act()}>{action}</Button>
          )}
        </>
      }
    >
      <p>{description}</p>
    </CornerCard>
  );
}
