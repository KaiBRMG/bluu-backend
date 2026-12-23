'use client';

import { useEffect, useRef } from 'react';
import { CircleCheck } from 'lucide-react';
import { Alert, Button, Card, Checkbox, ErrorMessage, Spinner } from '@heroui/react';
import { SHARE_PROBLEM_TEXT, type ScreenShare } from '../_lib/useScreenShare';
import { ShareButton } from './ShareButton';

export type CheckState = { state: 'idle' | 'uploading' | 'passed' | 'failed'; error: string };

interface ScreenCheckProps {
  share: ScreenShare;
  /** Requests the share and runs the check on it. */
  onShare: () => void;
  check: CheckState;
  onRetryCheck: () => void;
  confirmed: boolean;
  onConfirmed: (confirmed: boolean) => void;
}

/**
 * The step before Start: share the whole screen, see it in a preview, and say
 * so. Three things must hold before Start unlocks — the share is live, the
 * check still reached the server (which Start re-verifies), and the candidate
 * has confirmed the preview shows their screen and not only this window, which
 * no automated test can tell for certain (a Mac without permission can share
 * the wallpaper alone).
 */
export function ScreenCheck({ share, onShare, check, onRetryCheck, confirmed, onConfirmed }: ScreenCheckProps) {
  const preview = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = preview.current;
    if (!el) return;
    el.srcObject = share.stream;
    if (share.stream) void el.play().catch(() => {});
  }, [share.stream]);

  if (!share.supported) {
    return (
      <Alert status="warning" role="alert" className="max-w-prose">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>You need a computer for this test</Alert.Title>
          <Alert.Description>{SHARE_PROBLEM_TEXT.unsupported}</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  return (
    <Card className="w-full max-w-prose gap-4 p-5">
      <div>
        <h3 className="text-base font-semibold">Screen check</h3>
        {!share.stream && (
          <p className="mt-1 text-sm text-muted">
            Share your entire screen. Pick the screen you will work on, not a single window or tab.
          </p>
        )}
      </div>

      {!share.stream ? (
        <ShareButton share={share} onPress={onShare} />
      ) : (
        <>
          <video
            ref={preview}
            muted
            playsInline
            aria-label="Preview of your shared screen"
            className="aspect-video w-full rounded-xl border border-border bg-background object-contain"
          />
          <div className="text-sm" role="status">
            {check.state === 'uploading' || check.state === 'idle' ? (
              <p className="flex items-center gap-2 text-muted">
                <Spinner className="activity-spinner" size="sm" />
                Checking the recording reaches us…
              </p>
            ) : check.state === 'passed' ? (
              <p className="flex items-center gap-2">
                <CircleCheck className="size-4 text-success" aria-hidden />
                Your screen is being received.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <ErrorMessage role="alert" className="text-sm">{check.error}</ErrorMessage>
                <Button variant="secondary" size="sm" onPress={onRetryCheck}>Try again</Button>
              </div>
            )}
          </div>
          <Checkbox variant="secondary" isSelected={confirmed} onChange={onConfirmed}>
            <Checkbox.Content className="items-start">
              <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
              The preview shows my whole screen, including windows from other apps, not just this browser window.
            </Checkbox.Content>
          </Checkbox>
          <Button variant="ghost" size="sm" className="-ml-2 self-start" onPress={() => share.release()}>
            Share a different screen
          </Button>
        </>
      )}
    </Card>
  );
}
