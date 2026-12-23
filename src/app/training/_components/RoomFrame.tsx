'use client';

import { Button, ErrorMessage, ProgressBar } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import type { TestDef } from '@/lib/training/modules';
import type { AttemptView } from '@/lib/training/types';
import type { ScreenShare } from '../_lib/useScreenShare';
import { OFFLINE_TEXT, useOnline, useRoomGuards } from '../_lib/useRoomGuards';
import { Countdown } from './Countdown';
import { ScreenLock } from './ScreenLock';

interface RoomFrameProps {
  test: TestDef;
  attempt: AttemptView;
  now: () => number;
  share: ScreenShare;
  /** The attempt is recorded and the screen is not shared: everything is covered until it is. */
  screenLocked: boolean;
  expired: boolean;
  onExpire: () => void;
  /** Said while segment uploads keep failing; null when they are not. */
  recordingWarning: string | null;
  progress: { value: number; total: number; text: string; label: string; note?: string };
  /** Beside the clock from `lg`. The room shows the same buttons itself below that. */
  tools?: React.ReactNode;
  finish: {
    label: string;
    body: string;
    cancelLabel: string;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    pending: boolean;
    error: string;
    onConfirm: () => void;
  };
  children: React.ReactNode;
}

/**
 * What both rooms share: the work on the left, the clock's rail on the right
 * (a pinned band below `lg`) with progress, the recording line and Finish, the
 * warnings that must be seen from anywhere on the page, and the lock.
 */
export function RoomFrame({ test, attempt, now, share, screenLocked, expired, onExpire, recordingWarning, progress, tools, finish, children }: RoomFrameProps) {
  useRoomGuards();
  const online = useOnline();

  return (
    <>
      <div
        inert={screenLocked}
        className="mx-auto w-full max-w-6xl px-5 sm:px-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-14"
      >
        <Countdown
          deadlineMs={attempt.deadlineMs}
          durationMs={test.durationMs}
          now={now}
          onExpire={onExpire}
          title={`${test.id} ${test.title}`}
          screenLocked={screenLocked}
          alerts={
            <>
              {!online && !expired && <p role="alert" className="text-warning-soft-foreground">{OFFLINE_TEXT}</p>}
              {recordingWarning && share.stream && !expired && online && (
                <p role="alert" className="text-warning-soft-foreground">{recordingWarning}</p>
              )}
              {finish.error && <ErrorMessage role="alert" className="text-sm">{finish.error}</ErrorMessage>}
            </>
          }
          className="lg:col-start-2 lg:row-start-1 lg:self-start"
        >
          <div className="flex items-center gap-2 sm:gap-3 lg:flex-col lg:items-stretch lg:gap-4">
            <div className="flex flex-col gap-2 text-right lg:text-left">
              <p className="text-sm font-medium tabular-nums">{progress.text}</p>
              <ProgressBar aria-label={progress.label} value={progress.value} maxValue={progress.total} size="sm">
                <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
              </ProgressBar>
              {progress.note && <p className="hidden text-xs text-muted tabular-nums lg:block">{progress.note}</p>}
              {attempt.recording && share.stream && (
                <p className="flex items-center justify-end gap-2 text-xs text-muted lg:justify-start">
                  <span className="size-2 rounded-full bg-danger" aria-hidden />
                  <span className="lg:hidden">Recording</span>
                  <span className="hidden lg:inline">Your screen is being recorded</span>
                </p>
              )}
            </div>
            {tools && <div className="hidden flex-col gap-2 lg:flex">{tools}</div>}
            <Button
              variant="outline"
              className="shrink-0 lg:w-full"
              isDisabled={expired || screenLocked}
              onPress={() => finish.onOpenChange(true)}
            >
              {finish.label}
            </Button>
          </div>
        </Countdown>

        <div className="min-w-0 py-6 lg:col-start-1 lg:row-start-1 lg:py-10">
          <h1 className="text-2xl font-semibold text-balance sm:text-3xl">{test.id} · {test.title}</h1>
          {children}
        </div>
      </div>

      <ConfirmDialog
        open={finish.isOpen && !screenLocked}
        status="warning"
        title="Finish now?"
        body={finish.body}
        cancelLabel={finish.cancelLabel}
        confirmLabel="Finish now"
        confirmVariant="primary"
        pending={finish.pending}
        onCancel={() => finish.onOpenChange(false)}
        onConfirm={finish.onConfirm}
      />
      {screenLocked && <ScreenLock share={share} deadlineMs={attempt.deadlineMs} now={now} />}
    </>
  );
}
