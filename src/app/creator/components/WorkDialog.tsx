'use client';

import { useState, type ReactNode } from 'react';
import { CircleCheck, ExternalLink, Info } from 'lucide-react';
import { Button, Chip, Link, Modal } from '@heroui/react';
import { formatAmount, type CampaignEntry } from '@/lib/campaignTracking';
import { cn } from '@/lib/utils';
import { countdownLabel, customPlatformLabel, type AgendaItem, type ContentEntry } from '../lib/agenda';
import { TAP, TYPE_META, URGENCY, type CustomType } from '../theme';
import { ExternalButton } from './PortalPage';

/** A dialog that rises from the bottom of a phone, with its actions always in view. */
export function PortalDialog({ open, onClose, title, meta, children, footer }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Modal>
      <Modal.Backdrop isOpen={open} onOpenChange={next => { if (!next) onClose(); }}>
        <Modal.Container placement="auto" className="max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <Modal.Dialog>
            {/* The button is 24px; the pseudo-element makes the target 44px. */}
            <Modal.CloseTrigger className="before:absolute before:-inset-2.5 before:content-['']" />
            <Modal.Header className="gap-1.5 pr-10">
              <Modal.Heading className="[overflow-wrap:anywhere]">{title}</Modal.Heading>
              {meta && <div className="flex flex-wrap items-center gap-2 text-sm text-muted">{meta}</div>}
            </Modal.Header>
            <Modal.Body className="[overflow-wrap:anywhere]">{children}</Modal.Body>
            {footer && <Modal.Footer className="flex-col items-stretch">{footer}</Modal.Footer>}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

/**
 * One piece of work in full.
 *
 * A custom can only be completed here, never from its row: they are high-value,
 * and opening it first is the deliberate second step. The button says "Done",
 * because that is what it means to the creator; the review that follows is the
 * manager's.
 */
export function WorkDialog({ item, driveLink, todayKey, busy, onClose, onComplete }: {
  item: AgendaItem | null;
  driveLink?: string | null;
  todayKey: string;
  busy: boolean;
  onClose: () => void;
  onComplete: (item: AgendaItem) => void;
}) {
  // Kept while the dialog closes, so it does not empty on its way out.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  if (!shown) return null;

  const { custom, content } = shown;
  const platform = custom && customPlatformLabel(custom);
  return (
    <PortalDialog
      open={item !== null} onClose={onClose}
      title={custom ? <><span className="sr-only">Custom request </span><span className="font-mono">{custom.CR}</span></> : content?.contentSummary || 'Content'}
      meta={
        <>
          {shown.typeLabel}
          {platform && <Chip size="sm" variant="soft">{platform}</Chip>}
          {shown.contentTypeLabel && <Chip size="sm" variant="soft">{shown.contentTypeLabel}</Chip>}
          {shown.priority && <Chip size="sm" variant="soft">{shown.priority} priority</Chip>}
        </>
      }
      footer={
        <>
          {custom?.type === 'CR' && driveLink && (
            <ExternalButton href={driveLink} className="w-full"><ExternalLink className="size-4" aria-hidden /> Upload to Drive</ExternalButton>
          )}
          <Button size="lg" fullWidth className={TAP} isPending={busy} onPress={() => { onComplete(shown); onClose(); }}>
            <CircleCheck aria-hidden /> Done
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 pt-3">
        {shown.dueLabel && (
          <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-surface-secondary px-4 py-3">
            <span className="text-xs">{custom?.type === 'Call' ? 'Call time' : 'Due'}</span>
            <span className="flex flex-wrap items-baseline justify-end gap-x-2 text-right">
              <span className="font-medium text-foreground">{shown.dueLabel}</span>
              <span className={cn('text-xs font-medium tabular-nums', shown.urgency === 'late' && URGENCY.late.text)}>{countdownLabel(shown, todayKey)}</span>
            </span>
          </div>
        )}
        {custom && <CustomDetail entry={custom} fan={shown.title} />}
        {content && <ContentDetail entry={content} />}
      </div>
    </PortalDialog>
  );
}

function CustomDetail({ entry, fan }: { entry: CampaignEntry; fan: string }) {
  const infoText = TYPE_META[entry.type as CustomType]?.infoText;
  return (
    <>
      <dl className="grid grid-cols-2 gap-4">
        <Field label="Fan" wide>
          <span className="font-medium">{fan}</span>
          {entry.profileLink && (
            <Link href={entry.profileLink} target="_blank" rel="noreferrer" className={cn('-mb-3 flex w-fit items-center gap-1 text-xs text-accent-soft-foreground', TAP)}>
              View profile <ExternalLink className="size-3" aria-hidden />
            </Link>
          )}
        </Field>
        {entry.description && <Field label="What they asked for" wide><span className="whitespace-pre-line leading-relaxed">{entry.description}</span></Field>}
        {entry.length && <Field label="Length">{entry.length}</Field>}
        {entry.socialPlatform && <Field label="Platform">{entry.socialPlatform}</Field>}
        {entry.socialUsername && <Field label="Username">@{entry.socialUsername}</Field>}
        {entry.address && <Field label="Address" wide>{entry.address}</Field>}
        <Field label="Total"><span className="font-medium tabular-nums">{formatAmount(entry.totalAmount)}</span></Field>
        <Field label="Paid so far"><span className="tabular-nums">{formatAmount(entry.amountPaid)}</span></Field>
      </dl>
      {infoText && (
        <p className="flex gap-2.5 rounded-2xl bg-surface-secondary px-4 py-3 text-xs leading-relaxed">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {infoText}
        </p>
      )}
      <p className="text-xs">Amounts here are internal tracking figures for coordination.</p>
    </>
  );
}

function ContentDetail({ entry }: { entry: ContentEntry }) {
  const rows = entry.description.filter(r => r.qty || r.content);
  if (rows.length === 0 && !entry.comment) return null;
  return (
    <dl className="grid gap-4">
      {rows.length > 0 && (
        <Field label="What's needed" wide>
          <ul className="flex flex-col gap-1.5">
            {rows.map((r, i) => (
              <li key={i} className="flex items-baseline gap-2">
                {r.qty && <Chip size="sm" variant="soft" className="shrink-0 tabular-nums">{r.qty}</Chip>}
                <span className="leading-relaxed">{r.content}</span>
              </li>
            ))}
          </ul>
        </Field>
      )}
      {entry.comment && <Field label="Note from your manager" wide><span className="whitespace-pre-line leading-relaxed">{entry.comment}</span></Field>}
    </dl>
  );
}

function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-full')}>
      <dt className="mb-1 text-xs">{label}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
