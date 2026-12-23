'use client';

import { ScreenShare as ScreenShareIcon } from 'lucide-react';
import { Button, ErrorMessage, Spinner } from '@heroui/react';
import { SHARE_PROBLEM_TEXT, type ScreenShare } from '../_lib/useScreenShare';

/**
 * "Share your screen", with what went wrong last time above it — the one way a
 * share is started, from the screen check and from the lock alike.
 */
export function ShareButton({
  share,
  onPress,
  fullWidth,
  autoFocus,
}: {
  share: ScreenShare;
  onPress: () => void;
  fullWidth?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      {share.problem && <ErrorMessage role="alert" className="text-sm">{SHARE_PROBLEM_TEXT[share.problem]}</ErrorMessage>}
      <Button autoFocus={autoFocus} fullWidth={fullWidth} onPress={onPress} isPending={share.busy}>
        {share.busy ? <Spinner className="activity-spinner" color="current" size="sm" /> : <ScreenShareIcon aria-hidden />}
        Share your screen
      </Button>
    </div>
  );
}
