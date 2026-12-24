'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Button as PlainButton } from 'react-aria-components';
import { Button, Chip, Drawer, Link, Skeleton, toast } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { useCopied } from '@/hooks/useCopied';
import { useSubmissionDetail } from '@/hooks/useModelSubmissions';
import { telegramUrl, whatsappUrl } from '@/lib/creatorOnboarding';
import { NO_DRAG } from '@/lib/drawerDrag';
import { SUBMISSION_STATUS_META } from '@/lib/modelSubmissions';
import { cn } from '@/lib/utils';
import type { ModelSubmissionDetail, SubmissionStatus } from '@/types/modelSubmission';
import { shortDate } from './DecidedTable';
import { PhotoSteps, useArrowKeys, usePreload } from './PhotoFrame';

/** The full record: every photo at full size on the left, every answer beside it. */
export function SubmissionDrawer({ id, onClose, onSetStatus }: {
  id: string | null;
  onClose: () => void;
  onSetStatus: (id: string, status: SubmissionStatus) => void;
}) {
  const { detail, error, retry } = useSubmissionDetail(id);
  return (
    <Drawer>
      <Drawer.Backdrop isOpen={id !== null} onOpenChange={open => { if (!open) onClose(); }}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-5xl">
            <Drawer.CloseTrigger />
            {detail ? (
              // Keyed, so the next applicant starts at their own first photo.
              <Record key={detail.id} detail={detail} onSetStatus={status => { onSetStatus(detail.id, status); onClose(); }} />
            ) : (
              <>
                <Drawer.Header className="pr-12"><Drawer.Heading>Application</Drawer.Heading></Drawer.Header>
                <Drawer.Body>
                  {error ? <LoadError message={error} onRetry={retry} /> : (
                    <div className="grid h-full gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" aria-busy="true" aria-label="Loading the application">
                      <Skeleton className="h-[60vh] rounded-2xl" />
                      <div className="flex flex-col gap-4">{[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 rounded-xl" />)}</div>
                    </div>
                  )}
                </Drawer.Body>
              </>
            )}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

function Record({ detail: d, onSetStatus }: { detail: ModelSubmissionDetail; onSetStatus: (status: SubmissionStatus) => void }) {
  const { label, color } = SUBMISSION_STATUS_META[d.status];
  return (
    <>
      <Drawer.Header className="pr-12">
        <div className="flex items-center gap-2">
          <Drawer.Heading className="truncate">{d.name}</Drawer.Heading>
          <Chip size="sm" variant="soft" color={color}>{label}</Chip>
        </div>
        <p className="text-sm tabular-nums text-muted">{d.age} · {d.city}, {d.country} · applied {shortDate(d.createdAt)}</p>
      </Drawer.Header>
      <Drawer.Body className="grid content-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Photos detail={d} />
        <Answers detail={d} />
      </Drawer.Body>
      <Drawer.Footer>
        {d.status === 'new' ? (
          <>
            <Button variant="secondary" onPress={() => onSetStatus('rejected')}>Reject</Button>
            <Button onPress={() => onSetStatus('approved')}>Approve</Button>
          </>
        ) : (
          <Button variant="secondary" onPress={() => onSetStatus('new')}>Move back to the queue</Button>
        )}
      </Drawer.Footer>
    </>
  );
}

/** Only the photo on screen is fetched at full size, plus its neighbours a moment later. */
function Photos({ detail: d }: { detail: ModelSubmissionDetail }) {
  const [index, setIndex] = useState(0);
  const preload = usePreload();
  const photos = useMemo(() => [
    ...d.selfies.map(p => ({ ...p, label: 'Selfie' })),
    ...d.bodyPhotos.map(p => ({ ...p, label: 'Body' })),
    ...d.earningsPhotos.map(p => ({ ...p, label: 'Earnings' })),
  ], [d]);
  const count = photos.length;
  const step = useCallback((delta: number) => setIndex(i => (i + delta + count) % count), [count]);
  useArrowKeys(count > 1, step);

  useEffect(() => {
    if (count < 2) return;
    const timer = setTimeout(() => {
      preload(photos[(index + 1) % count].url);
      preload(photos[(index - 1 + count) % count].url);
    }, 250);
    return () => clearTimeout(timer);
  }, [index, count, photos, preload]);

  const current = photos[index];
  if (!current) return <p className="text-sm text-muted">No photos on this application.</p>;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="relative flex h-[60vh] items-center justify-center overflow-hidden rounded-2xl bg-surface-secondary">
        {/* No `key`: a remount would blank the frame before a cached photo paints. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={current.url} width={current.width} height={current.height}
          alt={`${d.name}, ${current.label.toLowerCase()} photo, ${index + 1} of ${count}`}
          className="max-h-full w-auto max-w-full object-contain"
        />
        <span className="absolute left-2 top-2 rounded-full bg-overlay/80 px-2 py-0.5 text-xs tabular-nums">{current.label} · {index + 1} of {count}</span>
        {count > 1 && <PhotoSteps onStep={step} />}
      </div>
      {count > 1 && (
        <div className="flex gap-2 overflow-x-auto p-1">
          {photos.map((photo, i) => (
            <PlainButton
              key={photo.thumbUrl} onPress={() => setIndex(i)}
              aria-label={`Show ${photo.label.toLowerCase()} photo, ${i + 1} of ${count}`} aria-current={i === index || undefined}
              className={cn(
                'size-14 shrink-0 cursor-(--cursor-interactive) overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus',
                i === index ? 'ring-2 ring-accent' : 'opacity-60 hover:opacity-100',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.thumbUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
            </PlainButton>
          ))}
        </div>
      )}
    </div>
  );
}

/** `https://www.instagram.com/bluurock` → `instagram.com/bluurock`. */
const prettyUrl = (url: string) => url.replace(/^https?:\/\//i, '').replace(/^www\./i, '');

function Answers({ detail: d }: { detail: ModelSubmissionDetail }) {
  // Applicants rarely type the scheme. Resolved once, so the link and the copy
  // button can never disagree about where it points.
  const trial = d.trialLink && (/^https?:\/\//i.test(d.trialLink) ? d.trialLink : `https://${d.trialLink}`);
  const socials = [d.socialInstagram, d.socialTwitter, d.socialReddit].filter(Boolean);
  // `socialOther` is free text, and a record from before the per-platform fields
  // keeps everything in the joined block.
  const socialText = d.socialOther || (socials.length === 0 ? d.socialLinks : '');

  return (
    <dl className="flex min-w-0 flex-col divide-y divide-separator">
      <Answer label="Email" copy={d.email}><Out href={`mailto:${d.email}`}>{d.email}</Out></Answer>
      {d.telegram && (
        // Copies the whole link: it stays clickable wherever it is pasted.
        <Answer label="Telegram" copy={telegramUrl(d.telegram)}><Out href={telegramUrl(d.telegram)}>@{d.telegram}</Out></Answer>
      )}
      {d.whatsapp && <Answer label="WhatsApp" copy={d.whatsapp}><Out href={whatsappUrl(d.whatsapp)}>{d.whatsapp}</Out></Answer>}
      {/* A contact field on applications from before September 2026. */}
      {d.instagram && (
        <Answer label="Instagram" copy={`https://instagram.com/${d.instagram}`}><Out href={`https://instagram.com/${d.instagram}`}>@{d.instagram}</Out></Answer>
      )}
      <Answer label="Sexuality"><span className="capitalize">{d.sexuality}</span></Answer>
      <Answer label="Has OnlyFans">{d.hasOnlyFans ? 'Yes' : 'No'}</Answer>
      {/* One copy button for the whole set, which is how it is pasted elsewhere. */}
      <Answer label="Social media" copy={d.socialLinks}>
        {d.socialLinks ? (
          <span className="flex flex-col items-start gap-1.5">
            {socials.map(url => <Out key={url} href={url}>{prettyUrl(url)}</Out>)}
            {socialText && <span className="whitespace-pre-line">{socialText}</span>}
          </span>
        ) : <span className="text-muted">Not given</span>}
      </Answer>
      {d.hasOnlyFans && (
        <Answer label="Free trial link" copy={trial}>
          {trial ? <Out href={trial}>{prettyUrl(trial)}</Out> : <span className="text-muted">Not given</span>}
        </Answer>
      )}
      {d.reviewedByName && <Answer label="Decided by">{d.reviewedByName}{d.reviewedAt && `, ${shortDate(d.reviewedAt)}`}</Answer>}
    </dl>
  );
}

function Answer({ label, copy: value, children }: { label: string; copy?: string; children: ReactNode }) {
  const [copied, copy] = useCopied();
  return (
    <div className="py-3 first:pt-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 flex items-start gap-2 text-sm">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span>
        {value && (
          <Button
            isIconOnly size="sm" variant="ghost" className="-my-1.5" aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}
            onPress={async () => { if (!(await copy(value))) toast.danger('Could not copy. Select the text instead.'); }}
          >
            {copied ? <Check className="text-success" aria-hidden /> : <Copy aria-hidden />}
          </Button>
        )}
      </dd>
    </div>
  );
}

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" className="inline text-accent-soft-foreground">
      {children}<ExternalLink className="ml-1 inline size-3" aria-hidden />
    </Link>
  );
}
