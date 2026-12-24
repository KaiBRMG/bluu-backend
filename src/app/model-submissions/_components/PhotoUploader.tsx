'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Check, ImagePlus, RotateCw, X } from 'lucide-react';
import { Button, ErrorMessage, Spinner } from '@heroui/react';
import { Button as RowButton, DropZone, FileTrigger } from 'react-aria-components';
import { UPLOAD_ACCEPT } from '@/lib/modelSubmissions';
import { sendError } from '@/components/public/sendError';
import { cn } from '@/lib/utils';
import { prepareImage } from '../_lib/prepareImage';

export type PhotoKind = 'selfie' | 'body' | 'earnings';

export interface PhotoSlot {
  /** Stable local key. Independent of the server id, which arrives later. */
  key: string;
  previewUrl: string;
  status: 'uploading' | 'done' | 'error';
  /** Server-issued id, present once the upload succeeded. */
  id: string | null;
  error?: string;
  file: File;
}

interface PhotoUploaderProps {
  kind: PhotoKind;
  slots: PhotoSlot[];
  /**
   * A state setter, not a plain callback: several uploads can finish between two
   * renders, and each has to build on the one before it.
   */
  onChange: React.Dispatch<React.SetStateAction<PhotoSlot[]>>;
  max: number;
  min?: number;
  sessionId: string;
  token: string;
  /** Label announced to screen readers on the add button. */
  addLabel: string;
}

let slotCounter = 0;

/**
 * A grid of photo tiles that upload as soon as they're picked.
 *
 * Uploading on selection rather than on submit is the mobile-first call: the
 * applicant's photos are moving while they read the next question, so pressing
 * Submit is instant instead of a 40-second wait they might abandon. Each tile
 * owns its own state, so one failure never blocks the others and can be retried
 * in place.
 */
export function PhotoUploader({
  kind,
  slots,
  onChange,
  max,
  min,
  sessionId,
  token,
  addLabel,
}: PhotoUploaderProps) {
  // The latest slots, for an upload that finishes long after it was started.
  const slotsRef = useRef(slots);
  /** Why some of the last files picked were left out. */
  const [leftOut, setLeftOut] = useState('');
  useLayoutEffect(() => {
    slotsRef.current = slots;
  }, [slots]);

  const patch = useCallback(
    (key: string, changes: Partial<PhotoSlot>) => {
      onChange((prev) => prev.map((s) => (s.key === key ? { ...s, ...changes } : s)));
    },
    [onChange],
  );

  /**
   * Hands a stored photo back to the server: deletes the file and frees the
   * session's slot, so replacing a photo never costs capacity. Fire-and-forget
   * — the tile is already gone from the screen, and a failed release is our
   * bookkeeping problem, not something to interrupt the applicant with.
   */
  const release = useCallback(
    (id: string) => {
      void fetch('/api/model-submissions/upload', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, token, id }),
      }).catch(() => {});
    },
    [sessionId, token],
  );

  const upload = useCallback(
    async (slot: PhotoSlot) => {
      try {
        const prepared = await prepareImage(slot.file);
        const body = new FormData();
        body.append('sessionId', sessionId);
        body.append('token', token);
        body.append('kind', kind);
        body.append('file', prepared);

        const res = await fetch('/api/model-submissions/upload', { method: 'POST', body });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Upload failed. Tap to retry.');

        // The applicant may have removed this tile while it was in flight. The
        // file exists on the server now, so hand it straight back rather than
        // leaking a slot they can never see or clear.
        if (!slotsRef.current.some((s) => s.key === slot.key)) {
          release(data.id);
          return;
        }

        patch(slot.key, { status: 'done', id: data.id, error: undefined });
      } catch (error) {
        patch(slot.key, {
          status: 'error',
          id: null,
          error: sendError(error, 'Upload failed. Tap to retry.'),
        });
      }
    },
    [kind, patch, release, sessionId, token],
  );

  const addFiles = useCallback(
    (files: Iterable<File>) => {
      const room = max - slotsRef.current.length;
      if (room <= 0) return;
      const picked = Array.from(files);
      const images = picked.filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
      const accepted = images.slice(0, room);
      setLeftOut(
        images.length > room
          ? `You can add up to ${max}, so ${images.length - room} ${images.length - room === 1 ? 'was' : 'were'} left out.`
          : images.length < picked.length
            ? 'Only photos can go here, so the other files were left out.'
            : '',
      );
      if (accepted.length === 0) return;

      const created: PhotoSlot[] = accepted.map((file) => ({
        key: `slot-${++slotCounter}`,
        previewUrl: URL.createObjectURL(file),
        status: 'uploading',
        id: null,
        file,
      }));

      onChange((prev) => [...prev, ...created]);
      created.forEach((slot) => void upload(slot));
    },
    [max, onChange, upload],
  );

  const remove = useCallback(
    (key: string) => {
      const target = slotsRef.current.find((s) => s.key === key);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        // Already stored? Give the slot back so the replacement can go up.
        if (target.id) release(target.id);
      }
      setLeftOut('');
      onChange((prev) => prev.filter((s) => s.key !== key));
    },
    [onChange, release],
  );

  // NOTE: previews are revoked in `remove()` only, never on unmount. Slot state
  // is owned by the page, so this component unmounts every time the applicant
  // steps away — revoking here would blank every preview the moment they went
  // Back. The remaining handful of blobs are released when the page unloads.

  const full = slots.length >= max;
  const done = slots.filter((s) => s.status === 'done').length;
  const uploading = slots.some((s) => s.status === 'uploading');
  const failures = [
    ...new Set(
      slots
        .filter((s) => s.status === 'error')
        .map((s) => s.error ?? 'That photo could not be uploaded. Tap the tile to retry.'),
    ),
  ];

  return (
    <div className="flex flex-col gap-3">
      <DropZone
        aria-label={`${addLabel}: drop photos here`}
        getDropOperation={() => (full ? 'cancel' : 'copy')}
        onDrop={async (e) => {
          const files = await Promise.all(e.items.flatMap((item) => (item.kind === 'file' ? [item.getFile()] : [])));
          addFiles(files);
        }}
        className="grid grid-cols-3 gap-2.5 rounded-2xl outline-offset-4 outline-accent data-[drop-target]:outline-2 data-[drop-target]:outline-dashed sm:grid-cols-4"
      >
        {/* Fixed tiles: each preview is `absolute inset-0` so it is out of flow
            and cannot stretch its frame. An aspect-ratio box only *prefers* its
            size — a tall in-flow image grows it, and the grid would jump as each
            photo decoded. */}
        {slots.map((slot, i) => (
          <figure key={slot.key} className="relative aspect-3/4 overflow-hidden rounded-xl border border-border bg-surface">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slot.previewUrl}
              alt=""
              className={cn(
                'absolute inset-0 size-full object-cover transition-opacity duration-200',
                slot.status !== 'done' && 'opacity-45',
              )}
            />

            {slot.status === 'uploading' && (
              <span className="absolute inset-0 grid place-items-center" role="status" aria-label="Uploading photo">
                <Spinner className="activity-spinner" />
              </span>
            )}

            {slot.status === 'done' && (
              <span className="absolute bottom-1.5 left-1.5 grid size-5 place-items-center rounded-full bg-accent text-accent-foreground" aria-hidden>
                <Check className="size-3.5" strokeWidth={3} />
              </span>
            )}

            {slot.status === 'error' && (
              // The tile is far too small to hold the reason legibly, so it stays
              // a plain Retry target and the message renders under the grid.
              <RowButton
                onPress={() => {
                  patch(slot.key, { status: 'uploading', error: undefined });
                  void upload({ ...slot, status: 'uploading' });
                }}
                aria-label={`Retry photo ${i + 1}: ${slot.error ?? 'upload failed'}`}
                className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-background/70 px-1 text-center text-xs font-medium text-danger-soft-foreground outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus data-[focus-visible]:ring-inset"
              >
                <RotateCw className="size-4" aria-hidden />
                Retry
              </RowButton>
            )}

            <Button
              isIconOnly
              size="sm"
              variant="secondary"
              onPress={() => remove(slot.key)}
              aria-label={`Remove photo ${i + 1}`}
              className="absolute top-1.5 right-1.5"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </figure>
        ))}

        {!full && (
          <FileTrigger
            acceptedFileTypes={UPLOAD_ACCEPT.split(',')}
            allowsMultiple={max > 1}
            onSelect={(files) => { if (files) addFiles(files); }}
          >
            <RowButton className="flex aspect-3/4 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-separator bg-default text-muted transition-colors outline-none hover:bg-default-hover hover:text-foreground data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus">
              <ImagePlus className="size-6" aria-hidden />
              <span className="text-xs font-medium" aria-hidden>Add</span>
              <span className="sr-only">{addLabel}</span>
            </RowButton>
          </FileTrigger>
        )}
      </DropZone>

      <p className="text-sm text-muted tabular-nums" aria-live="polite">
        {uploading
          ? `Uploading… ${done} of ${slots.length} ready`
          : min
            ? `${done} of ${min} required · up to ${max}`
            : `${done} uploaded`}
      </p>

      {leftOut && <p role="status" className="text-sm text-warning-soft-foreground">{leftOut}</p>}

      {/* Why an upload failed. Deduplicated: five photos rejected for the same
          reason is one problem, not five. */}
      {failures.length > 0 && (
        <div role="alert" className="flex flex-col gap-1">
          {failures.map((message) => <ErrorMessage key={message}>{message}</ErrorMessage>)}
        </div>
      )}
    </div>
  );
}
