'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Receipt, X } from 'lucide-react';
import { Alert, Button, Card, Disclosure, Skeleton, toast } from '@heroui/react';
import { InfoTip, LEDGER_PPV_ATTRIBUTION, LEDGER_TIPS_ATTRIBUTION } from '@/components/analytics/analyticsUi';
import { PeriodPicker } from '@/components/analytics/PeriodPicker';
import { DisputeDetailDialog } from '@/components/disputes/DisputeDetailDialog';
import { disputeStage, OUTCOME_LABEL, verdictToast } from '@/components/disputes/disputeStatus';
import type { Facet } from '@/components/filters/FacetMenu';
import { FilterBar, type FilterGroup } from '@/components/filters/FilterBar';
import { Segmented } from '@/components/filters/Segmented';
import { SyncFreshness } from '@/components/onlymonster/SyncFreshness';
import { holderName } from '@/components/salary/SaleHolderNote';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useDisputesData } from '@/hooks/useDisputesData';
import { useUserData } from '@/hooks/useUserData';
import type { SaleDisputeOutcome } from '@/lib/disputes/disputeRules';
import { SALARY_HISTORY_START_MONTH } from '@/lib/salary/salaryConstants';
import { addDays, addMonths, currentDayKey, enumerateDays, formatDayLabel, formatMonthName } from '@/lib/salary/salaryDate';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import { undoToast } from '@/lib/undoToast';
import type { DisputeDocument } from '@/types/firestore';
import { DisputeMovesFeed } from './DisputeMovesFeed';
import { OnlyMonsterMappingSection } from './OnlyMonsterMappingSection';
import { BulkBar } from './sales/BulkBar';
import { LedgerTable } from './sales/LedgerTable';
import { ReassignSaleDialog } from './sales/ReassignSaleDialog';
import {
  attentionLines,
  inView,
  movable,
  OUTCOMES,
  SCHEDULE_REASON,
  scheduleTarget,
  VIEWS,
  type AllSalesResponse,
  type AttentionLine,
  type SaleMove,
  type SalesView,
} from './sales/salesLedger';

export type { SalesView } from './sales/salesLedger';

/**
 * CA Admin → Sales: every sale in a period, for the whole roster, newest first.
 *
 * What disputes moved leads, then **what needs a look** (every anomaly the ledger
 * can detect, each naming its rows and offering a way to them), then **the
 * ledger**, where any sale can be moved from its row or in bulk. The identity
 * mapping sits collapsed underneath.
 *
 * **Bluu Backend is the source of truth for sales.** Each row shows who holds it
 * here, with a `SaleHolderNote` wherever that was changed and why; every later
 * sync keeps a move. **Off schedule** is a sale held by someone other than the
 * agent the shift schedule put on that account at that moment (`scheduleMatch.ts`).
 *
 * **Disputes need one approval**, from the agent holding the sale, so the admin's
 * job here is oversight: overturn a move, or rule on a claim nobody holds.
 *
 * The server sends the whole period at once (≤ 93 days) and the page filters and
 * pages it in memory, so paging costs no Firestore reads (rule 9).
 */

const PAGE_SIZE = 50;
const MAX_DAYS = 93;

const KINDS = [
  { value: 'all', label: 'All' },
  { value: 'tip', label: 'Tips' },
  { value: 'ppv', label: 'PPV' },
] as const;
type Kind = (typeof KINDS)[number]['value'];
type Period = 'today' | '7d' | 'month' | 'last-month';

/** Everything that narrows the ledger. `null` is "any". */
interface Filters {
  query: string;
  agent: string | null;
  creatorId: string | null;
  kind: Kind;
  view: SalesView;
  outcome: SaleDisputeOutcome | null;
  /** A "Show them": the ledger narrowed to exactly those rows, whatever the rest says. */
  focus: { label: string; ids: Set<string> } | null;
}
const NO_FILTERS: Filters = { query: '', agent: null, creatorId: null, kind: 'all', view: 'all', outcome: null, focus: null };

/** Salary days, so a preset agrees with payroll whatever zone the reader is in. */
function presetRange(period: Period): { from: string; to: string } {
  const today = currentDayKey();
  const month = today.slice(0, 7);
  switch (period) {
    case 'today':
      return { from: today, to: today };
    case '7d':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: `${month}-01`, to: today };
    case 'last-month':
      return { from: `${addMonths(month, -1)}-01`, to: addDays(`${month}-01`, -1) };
  }
}

function rangeProblem({ from, to }: { from: string; to: string }): string | null {
  if (!from || !to) return 'Pick a start and an end date.';
  if (from > to) return 'The end date must be on or after the start date.';
  if (enumerateDays(from, to).length > MAX_DAYS) return `Pick at most ${MAX_DAYS} days at a time.`;
  if (to < `${SALARY_HISTORY_START_MONTH}-01`) return 'Salary history starts in September 2026.';
  return null;
}

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export default function AdminSales({ timezone, initialView = 'all' }: { timezone: string; initialView?: SalesView }) {
  const { userData } = useUserData();
  const isAdmin = userData?.groups?.includes('admin') === true || userData?.role === 'admin';
  const authFetch = useAuthFetch();

  const [period, setPeriod] = useState<Period | 'custom'>('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const range = period === 'custom' ? custom : presetRange(period);
  const problem = rangeProblem(range);
  const { data, loading, error, reload } = useAnalytics<AllSalesResponse>(
    problem ? null : `/api/ca-salary/sales?userId=all&from=${range.from}&to=${range.to}`,
  );

  // The page reads `?tab=disputes` after its first render, so a late
  // `initialView` must still land until the reader changes a filter themselves.
  const [picked, setPicked] = useState<Filters | null>(null);
  const filters = picked ?? { ...NO_FILTERS, view: initialView };
  const patch = (change: Partial<Filters>) => setPicked({ ...filters, ...change });

  const ledgerTop = useRef<HTMLDivElement>(null);
  const scrollToLedger = () => requestAnimationFrame(() => ledgerTop.current?.scrollIntoView({ block: 'start' }));

  // ── Disputes ──
  const { fetchDisputes, fetchDispute, setAdminApproval } = useDisputesData();
  /** Bumped after any dispute write, so the feed refetches with the ledger. */
  const [disputeRefresh, setDisputeRefresh] = useState(0);
  /** Bumped only by a ruling: an overturn or un-transfer cannot change what is waiting. */
  const [rulingsRefresh, setRulingsRefresh] = useState(0);
  const [rulings, setRulings] = useState<DisputeDocument[]>([]);
  const [detail, setDetail] = useState<DisputeDocument | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [openingDispute, setOpeningDispute] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchDisputes('admin-ruling')
      .then(r => !cancelled && setRulings(r.disputes))
      .catch(() => {
        /* only the ruling lines are missing; the feed and ledger still load */
      });
    return () => {
      cancelled = true;
    };
  }, [fetchDisputes, rulingsRefresh]);

  const openDetail = useCallback((dispute: DisputeDocument) => {
    setDetail(dispute);
    setDetailOpen(true);
  }, []);

  /** A ledger row carries only its outcome; the claim itself is read on demand. */
  const openClaim = useCallback(async (disputeId: string) => {
    setOpeningDispute(disputeId);
    try {
      openDetail(await fetchDispute(disputeId));
    } catch (err) {
      toast.danger(errorText(err, 'Could not open the dispute'));
    } finally {
      setOpeningDispute(null);
    }
  }, [fetchDispute, openDetail]);

  /** One dispute write: its toast, the refetches, and a throw so the caller keeps its form open. */
  const disputeWrite = async (write: () => Promise<string>, fallback: string) => {
    try {
      toast.success(await write());
      setDisputeRefresh(k => k + 1);
      await reload(true);
    } catch (err) {
      toast.danger(errorText(err, fallback));
      throw err;
    }
  };

  /** Reverse a holder's approval: every moved sale goes back. Reason required. */
  const overturn = (dispute: DisputeDocument, reason: string) =>
    disputeWrite(async () => {
      await setAdminApproval(dispute.id, 'Rejected', reason);
      const moved = dispute.transferResult?.transferred.length ?? 0;
      return moved > 0
        ? `Overturned · ${pluralise(moved, 'sale')} back with ${dispute.assignedToName || 'the agent the sync credits'}`
        : 'Overturned';
    }, 'Could not overturn the dispute');

  /** An admin's ruling: a claim nobody holds, or in a holder's place. */
  const rule = (id: string, verdict: 'Approved' | 'Rejected', reason?: string) =>
    disputeWrite(async () => {
      const { transferResult } = await setAdminApproval(id, verdict, reason);
      setRulingsRefresh(k => k + 1);
      return verdictToast(verdict, transferResult);
    }, 'Could not update the dispute');

  /** Revert one moved sale: the escape hatch for a partly wrong approval. */
  const untransfer = (saleId: string, reason: string) =>
    disputeWrite(async () => {
      await authFetch(`/api/ca-sales/${encodeURIComponent(saleId)}/transfer`, { method: 'DELETE', body: JSON.stringify({ reason }) });
      setDetail(prev =>
        prev ? { ...prev, untransfers: [...prev.untransfers, { saleId, by: '', at: new Date().toISOString(), reason }] } : prev,
      );
      return 'Transfer reverted. The sale is back with the agent the sync credits';
    }, 'Could not revert the transfer');

  /** The feed's "show them in the ledger": the moved sales, over the same window. */
  const showMovedInLedger = (windowDays: number) => {
    const today = currentDayKey();
    setPicked({ ...NO_FILTERS, view: 'disputed', outcome: 'moved' });
    setPeriod('custom');
    setCustom({ from: addDays(today, -(windowDays - 1)), to: today });
    scrollToLedger();
  };

  const attention = useMemo(() => (data ? attentionLines(data, rulings) : []), [data, rulings]);
  const follow = ({ target }: AttentionLine) => {
    if (target.kind === 'ruling') return openDetail(target.dispute);
    setPicked(target.kind === 'view' ? { ...NO_FILTERS, view: target.view } : { ...NO_FILTERS, focus: { label: target.label, ids: new Set(target.ids) } });
    scrollToLedger();
  };

  const month = currentDayKey().slice(0, 7);
  const rangeLabel = range.from === range.to ? formatDayLabel(range.from) : `${formatDayLabel(range.from)} – ${formatDayLabel(range.to)}`;
  const detailStage = detail ? disputeStage(detail) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">Sales</h2>
          <p className="max-w-prose text-sm text-muted">
            Every sale in the period, assigned and unassigned, on every creator, and what disputes moved. Net is gross less
            the platform deduction set on Rates. Days are salary days (SAST).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PeriodPicker
            options={[
              { value: 'today' as Period, label: 'Today' },
              { value: '7d' as Period, label: '7 days' },
              { value: 'month' as Period, label: formatMonthName(month) },
              { value: 'last-month' as Period, label: formatMonthName(addMonths(month, -1)) },
            ]}
            value={period}
            onPresetChange={setPeriod}
            from={range.from}
            to={range.to}
            onRangeChange={(from, to) => {
              setPeriod('custom');
              setCustom({ from, to });
            }}
          />
          <SyncFreshness className="ml-auto" onRefreshed={() => void reload(true)} />
        </div>
      </div>

      {/* Independent of the period: "most recent" keeps meaning most recent. */}
      <DisputeMovesFeed timezone={timezone} refreshKey={disputeRefresh} onOpen={openDetail} onOverturn={overturn} onShowAll={showMovedInLedger} />

      {problem ? (
        <p role="status" className="text-sm text-muted">{problem}</p>
      ) : (
        <>
          {error && <LoadError message={error} onRetry={() => reload(true)} />}
          {loading && !data && (
            <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading sales">
              <Skeleton className="h-24 rounded-3xl" />
              <Skeleton className="h-10 w-2/3 rounded-full" />
              <Skeleton className="h-[480px] rounded-3xl" />
            </div>
          )}
          {data && (
            <>
              <NeedsALook lines={attention} rangeLabel={rangeLabel} onFollow={follow} />
              <div ref={ledgerTop} className="scroll-mt-4">
                <Ledger
                  data={data}
                  range={`${range.from}:${range.to}`}
                  rangeLabel={rangeLabel}
                  filters={filters}
                  patch={patch}
                  onClear={() => setPicked(NO_FILTERS)}
                  timezone={timezone}
                  reload={reload}
                  openingDispute={openingDispute}
                  onOpenClaim={openClaim}
                  onPageChange={() => {
                    const top = ledgerTop.current;
                    if (top && top.getBoundingClientRect().top < 0) scrollToLedger();
                  }}
                />
              </div>
            </>
          )}
        </>
      )}

      <DisputeDetailDialog
        dispute={detail}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        timezone={timezone}
        onAction={detailStage === 'awaiting-ca' || detailStage === 'awaiting-admin' ? rule : undefined}
        onUntransfer={detail?.version === 2 && detailStage === 'approved' ? untransfer : undefined}
        onOverturn={detailStage === 'approved' ? overturn : undefined}
      />

      <Mapping isAdmin={isAdmin} timezone={timezone} />
    </div>
  );
}

/** Lines before the rest fold, so a bad month does not push the ledger off the screen. */
const LINES_SHOWN = 5;

/** Says so when there is nothing: a check that vanishes when it passes looks like one that never ran. */
function NeedsALook({ lines, rangeLabel, onFollow }: {
  lines: AttentionLine[];
  rangeLabel: string;
  onFollow: (line: AttentionLine) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  if (lines.length === 0) return <p className="text-sm text-muted">Nothing needs a look in {rangeLabel}.</p>;
  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content className="w-full min-w-0">
        <Alert.Title>{pluralise(lines.length, 'thing')} to look at</Alert.Title>
        <ul className="mt-1 w-full divide-y divide-separator text-sm">
          {(showAll ? lines : lines.slice(0, LINES_SHOWN)).map(line => (
            <li key={line.key} className="flex items-center justify-between gap-3 py-1">
              <span className="min-w-0">{line.text}</span>
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0"
                onPress={() => onFollow(line)}
                aria-label={`${line.target.kind === 'ruling' ? 'Review' : 'Show them'}: ${line.text}`}
              >
                {line.target.kind === 'ruling' ? 'Review' : 'Show them'}
              </Button>
            </li>
          ))}
        </ul>
        {lines.length > LINES_SHOWN && (
          <Button size="sm" variant="ghost" className="-ml-3" onPress={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : `Show ${lines.length - LINES_SHOWN} more`}
          </Button>
        )}
      </Alert.Content>
    </Alert>
  );
}

function Ledger({ data, range, rangeLabel, filters, patch, onClear, timezone, reload, openingDispute, onOpenClaim, onPageChange }: {
  data: AllSalesResponse;
  range: string;
  rangeLabel: string;
  filters: Filters;
  patch: (change: Partial<Filters>) => void;
  onClear: () => void;
  timezone: string;
  reload: (force?: boolean) => Promise<void>;
  openingDispute: string | null;
  onOpenClaim: (disputeId: string) => void;
  onPageChange: () => void;
}) {
  const authFetch = useAuthFetch();
  const { agent, creatorId, kind, view, outcome, focus } = filters;
  const needle = useDeferredValue(filters.query).trim().toLowerCase();

  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState<string | null>(null);
  /** `key` gives every opening a fresh dialog; `open` lets it animate shut with its sale. */
  const [reassign, setReassign] = useState<{ key: number; sale: SalarySale; open: boolean } | null>(null);
  const staleLocks = useMemo(() => new Set(data.flags.staleLocks), [data]);

  const { rows, views, outcomes, agents, creators } = useMemo(() => {
    const views = new Map<SalesView, number>();
    const outcomes = new Map<string, number>();
    const agents = new Map<string, Facet>();
    const creators = new Map<string, Facet>();
    const count = (into: Map<string, Facet>, value: string | null, label: string, matches: boolean) => {
      if (!value) return;
      const facet = into.get(value) ?? { value, label, count: 0 };
      if (matches) facet.count += 1;
      into.set(value, facet);
    };
    const rows: SalarySale[] = [];
    for (const s of data.sales) {
      const agentOk = !agent || s.userId === agent;
      const creatorOk = !creatorId || s.creatorId === creatorId;
      const restOk =
        (kind === 'all' || s.kind === kind) &&
        (!needle ||
          s.fanName.toLowerCase().includes(needle) ||
          s.fanId.includes(needle) ||
          s.employeeName.toLowerCase().includes(needle) ||
          (s.userId ? (data.names[s.userId] ?? '').toLowerCase().includes(needle) : false) ||
          s.saleId.toLowerCase().includes(needle));
      const mark = data.disputes[s.saleId];
      const viewOk = inView(s, view, data) && (view !== 'disputed' || !outcome || mark?.outcome === outcome);

      // Each number is how many rows choosing it would show.
      count(agents, s.userId, (s.userId && data.names[s.userId]) || s.userId || '', restOk && viewOk && creatorOk);
      count(creators, s.creatorId, s.creatorName || 'Unnamed creator', restOk && viewOk && agentOk);
      if (restOk && agentOk && creatorOk) {
        for (const v of VIEWS) if (inView(s, v.value, data)) views.set(v.value, (views.get(v.value) ?? 0) + 1);
        if (mark) outcomes.set(mark.outcome, (outcomes.get(mark.outcome) ?? 0) + 1);
        if (viewOk && !focus) rows.push(s);
      }
      if (focus?.ids.has(s.saleId)) rows.push(s);
    }
    const byLabel = (a: Facet, b: Facet) => a.label.localeCompare(b.label);
    return { rows, views, outcomes, agents: [...agents.values()].sort(byLabel), creators: [...creators.values()].sort(byLabel) };
  }, [data, agent, creatorId, kind, needle, view, outcome, focus]);

  // A new listing starts at page one.
  const listing = [range, agent, creatorId, kind, needle, view, outcome, focus?.label].join('|');
  const [paged, setPaged] = useState({ listing, page: 1 });
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(paged.listing === listing ? paged.page : 1, totalPages);
  const first = (page - 1) * PAGE_SIZE;
  const pageRows = useMemo(() => rows.slice(first, first + PAGE_SIZE), [rows, first]);
  const gross = useMemo(() => rows.reduce((sum, s) => sum + (s.removedAt ? 0 : s.signedGross), 0), [rows]);
  // Only rows on screen are ever acted on, so no page or filter change can carry
  // an invisible sale into the next move.
  const selected = pageRows.filter(s => picked.has(s.saleId) && movable(s, staleLocks));

  /** One request for one sale or a hundred, each its own transaction server-side. */
  const move = useCallback(async (moves: SaleMove[], reason: string) => {
    const result = (await authFetch('/api/ca-sales/transfer-bulk', {
      method: 'POST',
      body: JSON.stringify({ moves, reason }),
    })) as { moved: string[]; refused: Array<{ saleId: string; error: string }> };
    await reload(true);
    return result;
  }, [authFetch, reload]);

  const undoMove = useCallback(async (saleId: string, toUserId: string | null) => {
    try {
      const { refused } = await move([{ saleId, toUserId }], 'Undo — moved onto the shift schedule by mistake');
      if (refused.length) toast.danger(refused[0].error);
      else toast.success(`Back on ${holderName(toUserId, data.names)}`);
    } catch (err) {
      toast.danger(errorText(err, 'Could not undo'));
    }
  }, [move, data]);

  /** The off-schedule fix: one press onto the scheduled agent, with Undo back to whoever held it. */
  const moveToSchedule = useCallback(async (sale: SalarySale) => {
    const target = scheduleTarget(sale, data.schedule);
    if (!target) return;
    setMoving(sale.saleId);
    try {
      const { moved, refused } = await move([{ saleId: sale.saleId, toUserId: target }], SCHEDULE_REASON);
      if (refused.length) toast.danger(refused[0].error);
      else if (moved.length) {
        undoToast(`${formatUsd(sale.signedGross)} moved to ${holderName(target, data.names)}`, () => void undoMove(sale.saleId, sale.userId), { success: true });
      }
    } catch (err) {
      toast.danger(errorText(err, 'Could not move the sale'));
    } finally {
      setMoving(null);
    }
  }, [move, undoMove, data]);

  const openReassign = useCallback(
    (sale: SalarySale) => setReassign(prev => ({ key: (prev?.key ?? 0) + 1, sale, open: true })),
    [],
  );

  const moveSelected = async (moves: SaleMove[], reason: string) => {
    try {
      const { moved, refused } = await move(moves, reason);
      if (moved.length) toast.success(`${pluralise(moved.length, 'sale')} moved`);
      if (refused.length) toast.danger(`${pluralise(refused.length, 'sale')} not moved`, { description: refused[0].error });
      // The refused stay ticked, so the reader can see which did not move.
      setPicked(new Set(refused.map(r => r.saleId)));
      return true;
    } catch (err) {
      toast.danger(errorText(err, 'Could not move the sales'));
      return false;
    }
  };

  const narrowed = filters.query.trim() !== '' || agent !== null || creatorId !== null || kind !== 'all';
  const hasFilters = narrowed || view !== 'all' || outcome !== null;
  const showDispute = view === 'disputed' && !focus;

  const menus: FilterGroup[] = [
    { key: 'agent', label: 'Held by', facets: agents, selected: agent ? [agent] : [], single: true, onChange: ([v]) => patch({ agent: v ?? null }) },
    { key: 'creator', label: 'Creator', facets: creators, selected: creatorId ? [creatorId] : [], single: true, onChange: ([v]) => patch({ creatorId: v ?? null }) },
  ];
  if (view === 'disputed') {
    menus.push({
      key: 'outcome',
      label: 'Outcome',
      facets: OUTCOMES.map(o => ({ value: o, label: OUTCOME_LABEL[o], count: outcomes.get(o) ?? 0 })).filter(f => f.count > 0 || f.value === outcome),
      selected: outcome ? [outcome] : [],
      single: true,
      onChange: ([v]) => patch({ outcome: (v as SaleDisputeOutcome) ?? null }),
    });
  }

  return (
    <section className="flex flex-col gap-3" aria-label="All sales">
      {focus ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p className="text-muted">Showing <span className="font-medium text-foreground">{focus.label}</span></p>
          <Button size="sm" variant="secondary" onPress={() => patch({ focus: null })}>
            <X className="size-3.5" aria-hidden /> Back to the ledger
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              aria-label="Show"
              value={view}
              options={VIEWS.map(v => ({
                value: v.value,
                label: (
                  <>
                    {v.label}{' '}
                    <span className={v.value === 'off-schedule' && views.get(v.value) ? 'tabular-nums text-warning' : 'tabular-nums text-muted'}>
                      {(views.get(v.value) ?? 0).toLocaleString()}
                    </span>
                  </>
                ),
              }))}
              onChange={next => patch({ view: next, outcome: null })}
            />
            <div className="flex items-center gap-1">
              <Segmented aria-label="Kind" value={kind} options={KINDS} onChange={next => patch({ kind: next })} />
              <InfoTip text={`${LEDGER_TIPS_ATTRIBUTION} ${LEDGER_PPV_ATTRIBUTION}`} />
            </div>
          </div>
          <FilterBar
            searchLabel="Search sales by fan, agent or sale ID"
            placeholder="Search fan, agent or sale ID"
            query={filters.query}
            onQueryChange={query => patch({ query })}
            filters={menus}
            hasFilters={hasFilters}
            onClearAll={onClear}
          />
        </>
      )}

      {rows.length === 0 ? (
        <PageEmptyState icon={Receipt} {...emptyCopy()} />
      ) : (
        <>
          <BulkBar
            key={selected.length === 0 ? 'idle' : 'active'}
            selected={selected}
            schedule={data.schedule}
            names={data.names}
            onClear={() => setPicked(new Set())}
            onMove={moveSelected}
          />
          <LedgerTable
            rows={pageRows}
            data={data}
            staleLocks={staleLocks}
            picked={picked}
            onPick={setPicked}
            showDispute={showDispute}
            openingDispute={openingDispute}
            moving={moving}
            timezone={timezone}
            onOpenClaim={onOpenClaim}
            onMoveToSchedule={moveToSchedule}
            onReassign={openReassign}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm tabular-nums text-muted">
              {totalPages > 1 && `${(first + 1).toLocaleString()}–${(first + pageRows.length).toLocaleString()} of `}
              {pluralise(rows.length, 'sale')}
              {(view !== 'removed' || focus) && (
                <>
                  {' · '}
                  <span className="font-medium text-foreground">{formatUsd(gross)}</span> gross
                </>
              )}
            </p>
            <Pages page={page} totalPages={totalPages} onPageChange={next => { setPaged({ listing, page: next }); onPageChange(); }} />
          </div>
        </>
      )}

      {reassign && (
        <ReassignSaleDialog
          key={reassign.key}
          sale={reassign.sale}
          open={reassign.open}
          names={data.names}
          schedule={data.schedule}
          timezone={timezone}
          onClose={() => setReassign({ ...reassign, open: false })}
          onDone={() => {
            setReassign({ ...reassign, open: false });
            void reload(true);
          }}
        />
      )}
    </section>
  );

  function emptyCopy() {
    if (data.sales.length === 0) return { title: `No sales in ${rangeLabel}`, description: 'Sales arrive from the OnlyMonster sync three times a day.' };
    if (!focus && !narrowed && view === 'off-schedule') {
      return { title: 'Nothing off schedule', description: 'Every sale here is held by the agent on shift for its account, or nobody was scheduled on it.' };
    }
    if (!focus && !narrowed && view === 'disputed' && !outcome) return { title: 'No disputes', description: `No sale in ${rangeLabel} was disputed.` };
    if (!focus && !narrowed && view === 'unassigned') return { title: 'Nothing unassigned', description: `Every sale in ${rangeLabel} is held by an agent.` };
    if (!focus && !narrowed && view === 'removed') return { title: 'Nothing removed', description: `No sale in ${rangeLabel} was removed.` };
    return {
      title: 'Nothing matches these filters',
      description: 'Clear them to see every sale in the period.',
      action: <Button size="sm" variant="secondary" onPress={onClear}>Clear filters</Button>,
    };
  }
}

/** Which OnlyFans account and member is which Bluu creator and agent. Fetches only when opened. */
function Mapping({ isAdmin, timezone }: { isAdmin: boolean; timezone: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Disclosure isExpanded={open} onExpandedChange={setOpen}>
        <Disclosure.Heading>
          <Disclosure.Trigger className="flex w-full items-center justify-between gap-2 rounded-lg text-base font-medium">
            OnlyMonster mapping
            <Disclosure.Indicator />
          </Disclosure.Trigger>
        </Disclosure.Heading>
        {/* The body's own padding stays inside the clip, so focus rings are not cut. */}
        <Disclosure.Content className="-mx-2">
          <Disclosure.Body className="pt-3">
            {open && <OnlyMonsterMappingSection isAdmin={isAdmin} timezone={timezone} />}
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </Card>
  );
}
