'use client';

import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Description, FieldError, Input, Label, Modal, Skeleton, Tag, TagGroup, TextArea, TextField, toast } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { AttrChip, BasisTag, FanLabel, InfoTip, LEDGER_PPV_ATTRIBUTION, LEDGER_TIPS_ATTRIBUTION } from '@/components/analytics/analyticsUi';
import { CreatorCombobox } from '@/components/analytics/CreatorCombobox';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { DateRangeField } from '@/components/filters/DateRangeField';
import { Segmented } from '@/components/filters/Segmented';
import { LoadError } from '@/components/states/LoadError';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useMappedCreators } from '@/hooks/useMappedCreators';
import { useNow } from '@/hooks/useNow';
import { useOpenArchivedCreators } from '@/hooks/useOpenArchivedCreators';
import { MAX_DISPUTE_SALES } from '@/lib/disputes/disputeRules';
import { addMonths, currentMonthKey, formatDayLabel } from '@/lib/salary/salaryDate';
import { formatSaleDateTime, formatUsd, formatZoneOffset, localDayKey, pluralise } from '@/lib/salary/salaryFormat';
import { saleTypeLabel } from '@/lib/salary/saleTypes';
import { safeTimezone } from '@/lib/utils/timezone';
import { cn } from '@/lib/utils';
import { Person } from './disputeUi';

const COMMENT_MAX = 2000;

const KINDS = [
  { value: 'all', label: 'All' },
  { value: 'tip', label: 'Tips' },
  { value: 'ppv', label: 'PPV' },
] as const;
type Kind = (typeof KINDS)[number]['value'];

interface SearchRow {
  saleId: string;
  occurredAt: string;
  kind: 'tip' | 'ppv';
  type: string;
  gross: number;
  fanId: string;
  fanName: string;
  holder: { uid: string; displayName: string } | null;
  disputed: boolean;
  finalised: boolean;
}

type Picked = SearchRow & { creatorId: string };

/** One search's answer, kept with what was asked: one creator's sales must never show under another's name. */
interface Found {
  query: string;
  rows: SearchRow[];
  truncated: boolean;
  error: string | null;
}

const nounOf = (row: SearchRow) => (row.kind === 'ppv' ? 'PPV' : 'tip');

/** "1 dispute to Queen (2 sales), 1 to an admin (unassigned)": one per agent holding a sale (D5). */
function describeSplit(groups: Array<{ label: string; count: number }>): string {
  return groups
    .map((g, i) => `${i === 0 ? '1 dispute' : '1'} to ${g.label}${groups.length > 1 ? ` (${pluralise(g.count, 'sale')})` : ''}`)
    .join(', ');
}

/**
 * File a dispute — v2: claim specific sales (tips and PPVs), found by search.
 *
 * An approved dispute *moves the sale* inside Bluu Backend (the sales sources
 * are read-only), so the agent no longer types a sale's details; they pick the
 * sales themselves. The search is deliberately narrow (D6): one creator, a
 * window inside the open months (this month or last), no totals.
 *
 * **Selection persists across filter changes** — sales from two creators can go
 * into one claim. That is the opposite call from the admin bulk bar, and it is
 * deliberate: here the selection *is* the claim being built, not an action on
 * the rows in view. The footer shows it whole, with the split it will become
 * (one dispute per current holder, D5).
 *
 * A refused submission (a sale locked by someone else a moment ago) keeps the
 * dialog open with those rows marked in words. Nothing typed is lost.
 */
export function CreateDisputeDialog({ open, onOpenChange, timezone, onSubmitted }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timezone: string;
  /** Runs after a successful submission (the column refetches). */
  onSubmitted?: () => void | Promise<void>;
}) {
  const { user } = useAuth();
  const authFetch = useAuthFetch();
  const now = useNow();
  const mappedCreatorIds = useMappedCreators();
  // An archived creator's sales stay disputable until its archive month is finalised.
  const openArchivedIds = useOpenArchivedCreators();

  const [creatorId, setCreatorId] = useState<string | null>(null);
  // Unset means today, worked out as it is drawn: the dialog stays mounted for as
  // long as the window is open, which can be weeks.
  const [days, setDays] = useState<{ from: string; to: string } | null>(null);
  const [fanId, setFanId] = useState('');
  const [kind, setKind] = useState<Kind>('all');

  const [found, setFound] = useState<Found | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const [picked, setPicked] = useState<Map<string, Picked>>(new Map());
  const [refused, setRefused] = useState<Map<string, string>>(new Map());
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const zone = safeTimezone(timezone);
  const today = localDayKey(now, zone);
  const oldest = `${addMonths(currentMonthKey(now), -1)}-01`;
  const { from, to } = days ?? { from: today, to: today };
  const windowError =
    to < from ? 'The end is before the start.'
      : from < oldest ? 'Only this month and last can be disputed.'
        : null;

  // By creator and window only: the fan and type filters narrow the rows in hand,
  // so changing them costs no request.
  const query = creatorId && !windowError
    ? new URLSearchParams({ creatorId, from, to, timezone }).toString()
    : null;
  useEffect(() => {
    if (!open || !user || !query) return;
    let cancelled = false;
    authFetch(`/api/ca-sales/search?${query}`)
      .then(body => {
        if (!cancelled) setFound({ query, rows: body.rows ?? [], truncated: body.truncated === true, error: null });
      })
      .catch(err => {
        if (!cancelled) setFound({ query, rows: [], truncated: false, error: err instanceof Error ? err.message : 'The search failed.' });
      });
    return () => { cancelled = true; };
  }, [open, user, authFetch, query, retryKey]);

  const result = found && found.query === query ? found : null;
  const fanNeedle = fanId.trim();
  const rows = (result?.rows ?? []).filter(r => (!fanNeedle || r.fanId === fanNeedle) && (kind === 'all' || r.kind === kind));

  const pick = (row: SearchRow, on: boolean) => {
    setPicked(prev => {
      const next = new Map(prev);
      if (on && creatorId) next.set(row.saleId, { ...row, creatorId });
      else next.delete(row.saleId);
      return next;
    });
  };

  const selection = [...picked.values()];
  const split = useMemo(() => {
    const groups = new Map<string, { label: string; count: number }>();
    for (const row of picked.values()) {
      const key = row.holder?.uid ?? '__none__';
      const g = groups.get(key) ?? { label: row.holder ? row.holder.displayName || 'a former agent' : 'an admin (unassigned)', count: 0 };
      g.count += 1;
      groups.set(key, g);
    }
    return [...groups.values()];
  }, [picked]);
  const selectedGross = selection.reduce((sum, r) => sum + r.gross, 0);
  const tooMany = selection.length > MAX_DISPUTE_SALES;

  const reset = () => {
    setPicked(new Map());
    setRefused(new Map());
    setComment('');
    setCommentError(null);
    setSubmitError(null);
    setFanId('');
    setKind('all');
  };

  async function submit() {
    if (!user || submitting) return;
    const text = comment.trim();
    if (!text) {
      setCommentError('Say why these sales are yours. The decision rests on it.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/disputes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ saleIds: selection.map(r => r.saleId), Comment: text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (Array.isArray(body.refused)) {
          setRefused(new Map(body.refused.map((r: { saleId: string; label: string }) => [r.saleId, r.label])));
        }
        setSubmitError(body.error ?? `Could not file the dispute (${res.status})`);
        return;
      }
      const count = Array.isArray(body.disputes) ? body.disputes.length : 1;
      toast.success(count === 1 ? 'Dispute submitted' : `${count} disputes submitted, one per agent holding a sale`);
      reset();
      onOpenChange(false);
      await onSubmitted?.();
    } catch {
      setSubmitError('Could not reach the server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  let results;
  if (!creatorId) results = <Quiet>Pick a creator to find their sales.</Quiet>;
  else if (windowError) results = <Quiet>Pick other days to search.</Quiet>;
  else if (!result) {
    results = (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Searching for sales">
        {[0, 1, 2].map(i => <Skeleton key={i} className="h-11 rounded-xl" />)}
      </div>
    );
  } else if (result.error) {
    results = <LoadError message={result.error} onRetry={() => { setFound(null); setRetryKey(k => k + 1); }} />;
  } else if (rows.length === 0) {
    const what = kind === 'tip' ? 'tips' : kind === 'ppv' ? 'PPVs' : 'sales';
    const when = from === to ? `on ${formatDayLabel(from)}` : `between ${formatDayLabel(from)} and ${formatDayLabel(to)}`;
    results = <Quiet>No {what} {fanNeedle && `from fan ${fanNeedle} `}on this creator {when}, other than your own.</Quiet>;
  } else {
    results = (
      <PlainTable
        aria-label="Sales found"
        className="[&_.table\_\_scroll-container]:max-h-72 [&_.table\_\_scroll-container]:overflow-y-auto [&_table]:min-w-xl [&_td]:px-3 [&_td]:py-2 [&_th]:px-3"
      >
        <thead className="table__header sticky top-0 z-10">
          <tr>
            <th scope="col" className="table__column">Sale</th>
            <th scope="col" className="table__column">Type</th>
            <th scope="col" className="table__column">Fan</th>
            <th scope="col" className="table__column">Held by</th>
            <th scope="col" className="table__column text-right"><BasisTag basis="gross" /></th>
          </tr>
        </thead>
        <tbody className="table__body">
          {rows.map(row => {
            const reason = refused.get(row.saleId) ?? (row.disputed ? 'Already disputed' : row.finalised ? 'Month finalised' : null);
            const checked = picked.has(row.saleId);
            const when = formatSaleDateTime(row.occurredAt, zone);
            return (
              <tr key={row.saleId} className={cn('table__row', checked && '[&>td]:bg-[color-mix(in_oklab,var(--accent)_16%,var(--surface))]')}>
                <td className="table__cell">
                  <Checkbox
                    aria-label={`Claim the ${formatUsd(row.gross)} ${nounOf(row)} at ${when}${reason ? `. ${reason}` : ''}`}
                    isSelected={checked}
                    isDisabled={submitting || (reason !== null && !checked)}
                    onChange={on => pick(row, on)}
                  >
                    <Checkbox.Content>
                      <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                      <span className="whitespace-nowrap font-normal tabular-nums">{when}</span>
                    </Checkbox.Content>
                  </Checkbox>
                </td>
                <td className="table__cell"><AttrChip>{saleTypeLabel(row.type)}</AttrChip></td>
                <td className="table__cell max-w-40"><FanLabel name={row.fanName} fanId={row.fanId} className="block" /></td>
                <td className="table__cell max-w-44">
                  {row.holder ? <Person name={row.holder.displayName} photoURL={null} /> : <span className="text-muted">Unassigned</span>}
                  {reason && <span className={cn('block text-xs', refused.has(row.saleId) ? 'text-warning' : 'text-muted')}>{reason}</span>}
                </td>
                <td className="table__cell text-right font-medium tabular-nums">{formatUsd(row.gross)}</td>
              </tr>
            );
          })}
        </tbody>
      </PlainTable>
    );
  }

  return (
    <Modal.Backdrop
      isOpen={open}
      isKeyboardDismissDisabled={submitting}
      onOpenChange={next => {
        if (submitting) return;
        if (!next) setSubmitError(null);
        onOpenChange(next);
      }}
    >
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-3xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>New dispute</Modal.Heading>
            <p className="text-sm text-muted">
              Find the tips and PPVs that should be yours. Once the chat agent holding them approves, they move to your sales report and pay follows.
            </p>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <Label aria-hidden>Creator</Label>
                  <CreatorCombobox value={creatorId} onChange={setCreatorId} allowedIds={mappedCreatorIds} includeArchivedIds={openArchivedIds} placeholder="Pick a creator" />
                </div>
                <DateRangeField label="Days" start={from} end={to} min={oldest} max={today} isInvalid={windowError !== null} onChange={(start, end) => setDays({ from: start, to: end })} />
                <TextField className="min-w-36 flex-1" value={fanId} onChange={value => setFanId(value.replace(/\D/g, ''))}>
                  <Label>Fan ID (optional)</Label>
                  <Input inputMode="numeric" />
                </TextField>
              </div>
              {windowError
                ? <p role="alert" className="text-xs text-danger-soft-foreground">{windowError}</p>
                : <p className="text-xs text-muted">Search any days this month or last. Days and times are in your timezone ({formatZoneOffset(now, zone)}).</p>}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
                <Segmented aria-label="Type of sale" size="sm" value={kind} options={KINDS} onChange={setKind} />
                <span className="inline-flex items-center gap-1">Who gets tips <InfoTip text={LEDGER_TIPS_ATTRIBUTION} /></span>
                <span className="inline-flex items-center gap-1">Who gets PPVs <InfoTip text={LEDGER_PPV_ATTRIBUTION} /></span>
              </div>
              {results}
              {result?.truncated && <p className="text-xs text-warning">Only the first 500 are shown. Pick fewer days to see the rest.</p>}
            </div>

            {/* Outlives the filters above: the selection is the claim being built, and it can span creators. */}
            {selection.length > 0 && (
              <TagGroup
                size="sm"
                onRemove={keys => setPicked(prev => new Map([...prev].filter(([id]) => !keys.has(id))))}
              >
                <Label>Your claim</Label>
                <TagGroup.List>
                  {selection.map(row => (
                    <Tag key={row.saleId} id={row.saleId} textValue={`${formatUsd(row.gross)} ${nounOf(row)}`}>
                      <CreatorAvatar creatorId={row.creatorId} className="size-4 text-[10px]" />
                      <span className="tabular-nums">{formatUsd(row.gross)}</span>
                      {refused.has(row.saleId) && <span className="text-warning">{refused.get(row.saleId)}</span>}
                    </Tag>
                  ))}
                </TagGroup.List>
              </TagGroup>
            )}

            <TextField
              fullWidth
              isRequired
              validationBehavior="aria"
              isInvalid={commentError !== null}
              isDisabled={submitting}
              value={comment}
              maxLength={COMMENT_MAX}
              onChange={value => {
                setComment(value);
                setCommentError(null);
              }}
            >
              <Label>Why are these yours?</Label>
              <TextArea rows={3} placeholder="I was on shift with this fan, and they tipped after my PPV at 14:10." />
              {commentError ? <FieldError>{commentError}</FieldError> : <Description>The chat agent holding the sale reads this before they decide.</Description>}
            </TextField>

            {submitError && (
              <Alert status="danger" role="alert">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>Not submitted</Alert.Title>
                  <Alert.Description>{submitError}</Alert.Description>
                </Alert.Content>
              </Alert>
            )}
          </Modal.Body>

          <Modal.Footer className="flex-wrap items-center justify-between">
            <p className={cn('min-w-0 flex-1 text-sm tabular-nums', tooMany ? 'text-danger-soft-foreground' : 'text-muted')} aria-live="polite">
              {selection.length === 0 ? `Pick up to ${MAX_DISPUTE_SALES} sales.`
                : tooMany ? `${pluralise(selection.length, 'sale')} picked. A claim holds up to ${MAX_DISPUTE_SALES}.`
                  : `${pluralise(selection.length, 'sale')}, ${formatUsd(selectedGross)} gross: ${describeSplit(split)}`}
            </p>
            <div className="flex gap-2">
              <Button variant="tertiary" onPress={() => onOpenChange(false)} isDisabled={submitting}>Cancel</Button>
              <Button onPress={() => void submit()} isPending={submitting} isDisabled={selection.length === 0 || tooMany}>Submit dispute</Button>
            </div>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl bg-surface-secondary px-4 py-6 text-center text-sm text-muted">{children}</p>;
}
