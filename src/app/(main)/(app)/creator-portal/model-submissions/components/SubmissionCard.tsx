'use client';

import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { Button as PlainButton } from 'react-aria-components';
import { Button, Link } from '@heroui/react';
import { formatRelative, pluralise } from '@/lib/salary/salaryFormat';
import type { ModelSubmissionSummary, SubmissionStatus } from '@/types/modelSubmission';
import { PhotoSteps, usePreload } from './PhotoFrame';

/**
 * One applicant waiting for a decision. The photos page in place, so the common
 * question ("do the photos work?") never needs the full record.
 *
 * The frame is a fixed 9:16, the shape these photos are taken in, and everything
 * inside it is out of flow, so no upload can change a card's height. Wider photos
 * lose their sides here; the record shows them whole.
 */
export function SubmissionCard({ submission, onOpen, onSetStatus }: {
  submission: ModelSubmissionSummary;
  onOpen: () => void;
  onSetStatus: (status: SubmissionStatus) => void;
}) {
  const [index, setIndex] = useState(0);
  const preload = usePreload();
  const { name, thumbs: photos } = submission;
  const current = photos[Math.min(index, photos.length - 1)];

  // Neighbours load once paging starts: mounting every thumbnail up front would
  // fetch a dozen files per card on scroll.
  const step = (delta: number) => {
    const at = (i: number) => (i + photos.length) % photos.length;
    const next = at(index + delta);
    preload(photos[at(next + 1)]?.thumbUrl);
    preload(photos[at(next - 1)]?.thumbUrl);
    setIndex(next);
  };

  return (
    <li className="flex flex-col overflow-hidden rounded-3xl bg-surface">
      <div className="relative aspect-[9/16] overflow-hidden bg-surface-secondary">
        {current ? (
          <>
            <PlainButton
              onPress={onOpen}
              aria-label={`Open ${name}'s application`}
              className="absolute inset-0 cursor-(--cursor-interactive) outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
            >
              {/* No `key`: a remount would blank the frame before a cached photo paints. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={current.thumbUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
            </PlainButton>
            {photos.length > 1 && <PhotoSteps onStep={step} />}
            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-overlay/80 px-2 py-0.5 text-xs tabular-nums" aria-live="polite">
              {index + 1} of {photos.length}
            </span>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-muted">
            <ImageOff className="size-6" aria-hidden /> No photos
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 p-4">
        <div className="min-w-0">
          <p className="flex items-baseline gap-1.5">
            <Link onPress={onOpen} className="min-w-0 text-sm font-semibold text-foreground">
              <span className="truncate">{name}</span>
            </Link>
            <span className="text-sm tabular-nums text-muted">{submission.age}</span>
          </p>
          <p className="truncate text-xs text-muted">{submission.city}, {submission.country}</p>
          <p className="truncate text-xs tabular-nums text-muted">
            {pluralise(submission.photoCount, 'photo')}{submission.hasOnlyFans && ' · Has OnlyFans'} · {formatRelative(submission.createdAt)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" fullWidth variant="secondary" aria-label={`Reject ${name}`} onPress={() => onSetStatus('rejected')}>Reject</Button>
          <Button size="sm" fullWidth aria-label={`Approve ${name}`} onPress={() => onSetStatus('approved')}>Approve</Button>
        </div>
      </div>
    </li>
  );
}
