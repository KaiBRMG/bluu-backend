'use client';

import { Check, RotateCw, Upload } from 'lucide-react';
import { Button, Chip, ErrorMessage, Spinner } from '@heroui/react';
import { OUTPUT_ACCEPT } from '@/lib/training/modules';
import { cn } from '@/lib/utils';
import { fmtBytes } from '../_lib/upload';
import { FileDrop } from './FileDrop';

export interface SlotState {
  uploaded: boolean;
  busy: boolean;
  /** 0–1 while `busy`. */
  progress: number;
  previewUrl: string | null;
  bytes: number;
  error: string;
  /** The upload failed in a way that can succeed if sent again, and the file is still held. */
  retryable: boolean;
}

export const EMPTY_SLOT: SlotState = { uploaded: false, busy: false, progress: 0, previewUrl: null, bytes: 0, error: '', retryable: false };

interface SlotUploaderProps {
  /** The server's name for it: `T2 - 005`. Shown on the slot. */
  stem: string;
  state: SlotState;
  disabled: boolean;
  /** Why it cannot take an upload yet ("Choose an identity first"). */
  waitingFor?: string;
  onFile: (file: File) => void;
  /** Send the file that just failed again, without finding it a second time. */
  onRetry: () => void;
  compact?: boolean;
}

/**
 * One final-image slot: a drop zone that becomes the uploaded thumbnail. The
 * state — empty / uploading % / uploaded — is shown in words as well as shape.
 */
export function SlotUploader({ stem, state, disabled, waitingFor, onFile, onRetry, compact }: SlotUploaderProps) {
  const off = disabled || state.busy || !!waitingFor;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <p className="truncate text-sm font-medium tabular-nums">{stem}</p>
        {state.uploaded && !state.busy && (
          <Chip size="sm" color="success" className="shrink-0">
            <Check className="size-3" aria-hidden />
            <Chip.Label>Uploaded</Chip.Label>
          </Chip>
        )}
      </div>
      <FileDrop
        label={`${stem}: drop an image here`}
        isDisabled={off}
        accept={OUTPUT_ACCEPT}
        onFiles={([file]) => onFile(file)}
        action={<><Upload aria-hidden />{state.uploaded ? 'Replace' : 'Upload'}</>}
        className={compact ? 'min-h-16' : 'min-h-24'}
      >
        {state.previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={state.previewUrl}
            alt={`Your upload for ${stem}`}
            className={cn('shrink-0 rounded-lg object-cover', compact ? 'size-12' : 'size-20')}
          />
        )}
        <div className="min-w-0 flex-1 text-sm text-muted tabular-nums">
          {state.busy ? (
            <p className="flex items-center gap-2 text-foreground" role="status">
              <Spinner className="activity-spinner" size="sm" />
              Uploading {Math.round(state.progress * 100)}%
            </p>
          ) : state.uploaded ? (
            <p>{fmtBytes(state.bytes)}</p>
          ) : (
            <p>{waitingFor ?? 'Drop an image here, or choose a file.'}</p>
          )}
        </div>
      </FileDrop>
      {state.error && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <ErrorMessage role="alert" className="min-w-0 flex-1 text-sm">{state.error}</ErrorMessage>
          {state.retryable && (
            <Button variant="secondary" size="sm" isDisabled={off} onPress={onRetry} aria-label={`Retry the upload for ${stem}`}>
              <RotateCw aria-hidden />
              Retry
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
