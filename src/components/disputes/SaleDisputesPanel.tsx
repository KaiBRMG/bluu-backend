'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { ChevronRight, Plus, X } from 'lucide-react';
import { Button, Card, Chip, Skeleton, toast } from '@heroui/react';
import { Button as RowButton } from 'react-aria-components';
import { LoadError } from '@/components/states/LoadError';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { useDisputeSummary } from '@/hooks/useDisputeSummary';
import { useDisputesData } from '@/hooks/useDisputesData';
import type { DisputeDocument } from '@/types/firestore';
import { DISPUTES_OPEN_ALL_PARAM, disputeStage, formatMoney, formatSaleDateCompact, STAGE_LABEL, verdictToast } from './disputeStatus';
import { DisputeDrawer } from './DisputeDrawer';
import { DisputeScope, SaleDate, StageChip, type DisputeVerdict } from './disputeUi';
import { ReviewRow } from './ReviewRow';

/**
 * Sale Disputes — the dashboard's second column.
 *
 * ## Why disputes moved onto the dashboard
 *
 * `/ca-portal/disputes` was a whole page for a queue that is empty most days,
 * and it was the only place an agent could learn that a sale they had claimed
 * was decided. So they had to *remember to go and look* at a page that usually
 * had nothing on it — precisely the page nobody opens. Meanwhile the dashboard,
 * which they do open, ran at `max-w-5xl` with a third of the window unused
 * beside it.
 *
 * The queue now lives in that space and the page is a redirect. Everything the
 * page could do is one click away in the All-disputes dialog; this column is
 * the part with a deadline on it.
 *
 * ## What the column says, in priority order
 *
 * 1. **Needs your review.** Someone has claimed one of your sales; until you
 *    rule, they are not paid for it. The only block with buttons.
 * 2. **Decided.** What happened to the claims *you* filed. The decision
 *    notification is coalesced and lands in a tray (ca-salary.md §11), so this
 *    is the reliable channel — the same reasoning, and the same 14-day
 *    dismissible treatment, as `LeaveBalanceCard`'s leave decisions.
 * 3. **Your open disputes.** What is still open, and which desk it sits on.
 *
 * Decided sits above open on purpose: an outcome is news, a pending claim is
 * not, and the reader was already told about the pending one when they filed it.
 */

const DISMISSED_KEY = 'bluu_dispute_decisions_seen_v1';

/**
 * Did the reader arrive from the `/ca-portal/disputes` redirect?
 *
 * That route is all five dispute notifications' `actionUrl` and forwards here
 * carrying `?disputes=1`, so a message written months ago still lands its
 * reader in front of their disputes rather than their payslip.
 *
 * Read **lazily, as initial state** rather than in an effect that then calls
 * `setState` — the same shape as `readDismissed` and `LeaveBalanceCard`'s
 * dismissal list, and for the same reason: the effect version renders the
 * dashboard once without the dialog and immediately again with it, which is a
 * visible flash of the page the reader did not ask for. `useSearchParams` is
 * avoided deliberately; it would drag a Suspense boundary onto a dashboard
 * that has no other reason for one.
 */
function arrivedFromDisputesLink(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URL(window.location.href).searchParams.has(DISPUTES_OPEN_ALL_PARAM);
  } catch {
    return false;
  }
}

/**
 * Which decisions this browser has already acknowledged.
 *
 * Wrapped like `LeaveBalanceCard`'s: `localStorage` throws outright in a
 * private window and with site data blocked, and failing to an empty list shows
 * a decision again rather than hiding the only place it reliably appears.
 */
function readDismissed(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

// The workspace pulls in two feeds, a table and the pagination; the form pulls in
// the calendar and the pickers. Neither is needed until someone asks for it.
const AllDisputesDialog = dynamic(() => import('./AllDisputesDialog').then(m => m.AllDisputesDialog));
const CreateDisputeDialog = dynamic(() => import('./CreateDisputeDialog').then(m => m.CreateDisputeDialog));

export function SaleDisputesPanel({ timezone, className }: { timezone: string; className?: string }) {
  const { summary, loading, error, refetch } = useDisputeSummary();
  const { setCaApproval } = useDisputesData();

  const [createMounted, setCreateMounted] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [allMounted, setAllMounted] = useState(arrivedFromDisputesLink);
  const [allOpen, setAllOpen] = useState(arrivedFromDisputesLink);
  const [detail, setDetail] = useState<DisputeDocument | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Async dashboard widgets gate the boot screen (CLAUDE.md rule 8).
  useBootPhase('ca-dispute-summary', loading);

  const openDetail = useCallback((dispute: DisputeDocument) => {
    setDetail(dispute);
    setDetailOpen(true);
  }, []);

  const rule = useCallback(async (id: string, verdict: DisputeVerdict, reason?: string) => {
    try {
      const { transferResult } = await setCaApproval(id, verdict, reason);
      toast.success(verdictToast(verdict, transferResult));
      // Refetched, not spliced out: a ruling also changes the counts. The row's
      // buttons stay busy until this settles, so it cannot be ruled on twice.
      await refetch();
      // The row is gone, and keyboard focus with it.
      headingRef.current?.focus();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not update this dispute');
      throw err;
    }
  }, [setCaApproval, refetch]);

  const dismiss = useCallback((id: string) => {
    setDismissed(prev => {
      const next = [...prev, id];
      try {
        window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next.slice(-50)));
      } catch {
        /* see readDismissed */
      }
      return next;
    });
    headingRef.current?.focus();
  }, []);

  const decided = useMemo(
    () => (summary?.decided ?? []).filter(d => !dismissed.includes(d.id)),
    [summary, dismissed],
  );

  const openAll = useCallback(() => {
    setAllMounted(true);
    setAllOpen(true);
  }, []);

  const openCreate = useCallback(() => {
    setCreateMounted(true);
    setCreateOpen(true);
  }, []);

  // Consume the parameter once the dialog it opened is mounted, or the dialog
  // would reopen on every return to the dashboard for the rest of the session.
  useEffect(() => {
    if (!allMounted) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has(DISPUTES_OPEN_ALL_PARAM)) return;
    url.searchParams.delete(DISPUTES_OPEN_ALL_PARAM);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [allMounted]);

  // The record may rule on exactly what the column may.
  const detailActionable = Boolean(detail && summary?.review.disputes.some(d => d.id === detail.id));

  return (
    <Card role="region" aria-labelledby="sale-disputes" className={className}>
      <div>
        <h2 id="sale-disputes" ref={headingRef} tabIndex={-1} className="text-base font-medium outline-none">Sale disputes</h2>
        <p className="text-sm text-pretty text-muted">Rule on sales claimed off your report, and follow the ones you claimed.</p>
      </div>

      {/* A failed read is a state, never an empty list (ca-salary.md §6). Rows already
          on screen stay: they can still be acted on. */}
      {error && (
        <LoadError message={summary ? `${error}. What is below is from the last time this loaded.` : error} onRetry={refetch} />
      )}

      {loading ? <PanelSkeleton /> : summary && (
        <div className="flex flex-col gap-5">
          <Block
            title="Needs your review"
            count={summary.review.total > 0 && <Chip size="sm" variant="soft" color="warning" className="tabular-nums">{summary.review.total}</Chip>}
          >
            {summary.review.disputes.length === 0
              ? <p className="text-sm text-muted">Nothing waiting on you.</p>
              : (
                <ul className="flex flex-col gap-2">
                  {summary.review.disputes.map(d => <ReviewRow key={d.id} dispute={d} timezone={timezone} onOpen={openDetail} onAction={rule} />)}
                </ul>
              )}
            {summary.review.total > summary.review.disputes.length && <ShowAll total={summary.review.total} onPress={openAll} />}
          </Block>

          {decided.length > 0 && (
            <Block title="Recently decided">
              <ul className="flex flex-col divide-y divide-separator">
                {decided.map(d => <DecidedRow key={d.id} dispute={d} onOpen={openDetail} onDismiss={dismiss} />)}
              </ul>
            </Block>
          )}

          {summary.mine.total > 0 && (
            <Block title="Your open disputes" count={<span className="text-sm tabular-nums text-muted">{summary.mine.total}</span>}>
              <ul className="flex flex-col divide-y divide-separator">
                {summary.mine.disputes.map(d => <ClaimRow key={d.id} dispute={d} timezone={timezone} onOpen={openDetail} />)}
              </ul>
              {summary.mine.total > summary.mine.disputes.length && <ShowAll total={summary.mine.total} onPress={openAll} />}
            </Block>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-separator pt-3">
        <Button size="sm" variant="secondary" onPress={openCreate}><Plus className="size-4" aria-hidden /> New dispute</Button>
        <Button size="sm" variant="ghost" onPress={openAll}>All disputes</Button>
      </div>

      <DisputeDrawer dispute={detail} open={detailOpen} onOpenChange={setDetailOpen} timezone={timezone} onAction={detailActionable ? rule : undefined} />

      {allMounted && (
        <AllDisputesDialog
          open={allOpen}
          onOpenChange={next => {
            setAllOpen(next);
            // The dialog rules on the same disputes this column lists.
            if (!next) void refetch();
          }}
          timezone={timezone}
          onNewDispute={openCreate}
        />
      )}
      {createMounted && <CreateDisputeDialog open={createOpen} onOpenChange={setCreateOpen} timezone={timezone} onSubmitted={refetch} />}
    </Card>
  );
}

function Block({ title, count, children }: { title: string; count?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {count}
      </div>
      {children}
    </div>
  );
}

function ShowAll({ total, onPress }: { total: number; onPress: () => void }) {
  return <Button size="sm" variant="ghost" className="-ml-3 self-start" onPress={onPress}>Show all {total}</Button>;
}

/** A row with no decision on it: all of it opens the record. */
function OpenRow({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <RowButton
      aria-label={label}
      onPress={onPress}
      className="group -mx-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl px-2 py-2.5 text-left outline-none transition-colors hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-focus"
    >
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">{children}</span>
      <ChevronRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-foreground" aria-hidden />
    </RowButton>
  );
}

function Identity({ dispute }: { dispute: DisputeDocument }) {
  return (
    <span className="flex max-w-full items-center gap-2">
      <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(dispute.saleAmount)}</span>
      <DisputeScope dispute={dispute} />
    </span>
  );
}

function ClaimRow({ dispute, timezone, onOpen }: {
  dispute: DisputeDocument;
  timezone: string;
  onOpen: (d: DisputeDocument) => void;
}) {
  return (
    <li className="flex">
      <OpenRow
        label={`Open your ${formatMoney(dispute.saleAmount)} dispute, ${STAGE_LABEL[disputeStage(dispute)].toLowerCase()}`}
        onPress={() => onOpen(dispute)}
      >
        <Identity dispute={dispute} />
        <span className="flex max-w-full flex-wrap items-center gap-2">
          <StageChip dispute={dispute} />
          <SaleDate iso={dispute.saleDate} timezone={timezone} format={formatSaleDateCompact} className="text-sm text-muted" />
        </span>
      </OpenRow>
    </li>
  );
}

/** A verdict on one of the reader's claims, until they dismiss it. The words carry the outcome, not the colour. */
function DecidedRow({ dispute, onOpen, onDismiss }: {
  dispute: DisputeDocument;
  onOpen: (d: DisputeDocument) => void;
  onDismiss: (id: string) => void;
}) {
  const stage = disputeStage(dispute);
  const money = formatMoney(dispute.saleAmount);
  const outcome = stage === 'approved'
    // A v2 approval has already moved the sales; a legacy one is fixed by hand.
    ? dispute.version === 2 ? 'Approved, moved to your sales report' : 'Approved, moving to your report'
    : stage === 'declined-ca' ? `Declined by ${dispute.assignedToName || 'the reviewer'}`
      : stage === 'overturned' ? 'Overturned by an admin, the sale went back'
        : 'Rejected by an admin';

  return (
    <li className="flex items-center gap-3">
      <OpenRow label={`Open your ${money} dispute. ${outcome}`} onPress={() => onOpen(dispute)}>
        <Identity dispute={dispute} />
        <span className={`text-sm ${stage === 'approved' ? 'text-success' : 'text-danger-soft-foreground'}`}>{outcome}</span>
      </OpenRow>
      <Button isIconOnly size="sm" variant="ghost" className="shrink-0 text-muted" aria-label={`Dismiss the outcome of your ${money} dispute`} onPress={() => onDismiss(dispute.id)}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading your disputes">
      {[0, 1].map(block => (
        <div key={block} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-36 rounded-lg" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ))}
    </div>
  );
}
