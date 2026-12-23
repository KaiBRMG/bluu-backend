import { statusClassOf } from '@/lib/onlymonster/classify';
import type { SaleDisputeMark, SaleDisputeOutcome } from '@/lib/disputes/disputeRules';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import type { ScheduleMatch } from '@/lib/salary/scheduleMatch';
import type { DisputeDocument } from '@/types/firestore';

/** The sales ledger's data and rules, shared by its table, its bulk bar and its dialog. */

export interface AllSalesResponse {
  from: string;
  to: string;
  sales: SalarySale[];
  names: Record<string, string>;
  deductionRate: number;
  totals: { gross: number; count: number; reversals: number };
  unassigned: { tips: number; tipsGross: number; ppv: number; ppvGross: number; unmapped: number; claimed: number };
  mismatched: { dispute: number; admin: number; gross: number };
  schedule: Schedule;
  /** Only the sales a dispute ever claimed: the latest claim and what it did here. */
  disputes: Record<string, SaleDisputeMark>;
  flags: {
    attributionConflicts: string[];
    vanishedAfterFinalise: string[];
    removed: number;
    offSchedule: string[];
    staleLocks: string[];
    possibleDuplicates: string[];
    zeroGross: string[];
    archivedHolders: Array<{ uid: string; gross: number; count: number }>;
  };
  spansCutover: boolean;
}

export type Schedule = Record<string, ScheduleMatch>;
export type SaleMove = { saleId: string; toUserId: string | null };

/** The reason recorded when a sale is moved onto the shift schedule's agent. */
export const SCHEDULE_REASON = 'Matched to the shift schedule — on shift for this account at the time of sale';

/** Stands for "unassigned" in a list whose other values are uids. */
export const NOBODY = '__nobody__';

/** A row's source, as the ledger names it (BuddyX rows are frozen history). */
export const SOURCE_NAME = { infloww: 'Infloww', buddyx: 'BuddyX', onlymonster: 'OnlyMonster' } as const;

export type SalesView = 'all' | 'unassigned' | 'off-schedule' | 'disputed' | 'removed';

export const VIEWS: Array<{ value: SalesView; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'off-schedule', label: 'Off schedule' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'removed', label: 'Removed' },
];

/** The Disputed view's outcome filter, in the order a reader scans for trouble. */
export const OUTCOMES: SaleDisputeOutcome[] = ['moved', 'open', 'skipped', 'declined', 'overturned', 'reverted', 'rejected'];

export function inView(s: SalarySale, view: SalesView, data: AllSalesResponse): boolean {
  switch (view) {
    case 'all':
      return !s.removedAt;
    case 'unassigned':
      return !s.removedAt && !s.userId;
    case 'off-schedule':
      return data.schedule[s.saleId]?.differs === true;
    case 'disputed':
      // Removed rows included: a dispute's outcome is history worth keeping.
      return Boolean(data.disputes[s.saleId]);
    case 'removed':
      return Boolean(s.removedAt);
  }
}

/** The one agent the schedule had on this sale's account, when moving it there is a single, unambiguous fix. */
export function scheduleTarget(sale: SalarySale, schedule: Schedule): string | null {
  const match = schedule[sale.saleId];
  if (!match?.differs || match.scheduled.length !== 1) return null;
  return match.scheduled[0] === sale.userId ? null : match.scheduled[0];
}

/** Whether a row can be moved here at all — the client half of `reassignRefusal`; the server re-checks. */
export function movable(sale: SalarySale, staleLocks: Set<string>): boolean {
  return !sale.removedAt && (!sale.disputeId || staleLocks.has(sale.saleId));
}

// ─── What needs a look ───────────────────────────────────────────────

/** Where a line leads: a claim to rule on, a view, or exactly the rows it names. */
export type AttentionTarget =
  | { kind: 'ruling'; dispute: DisputeDocument }
  | { kind: 'view'; view: SalesView }
  | { kind: 'rows'; label: string; ids: string[] };

export interface AttentionLine {
  key: string;
  text: string;
  target: AttentionTarget;
}

/** OnlyMonster's strict shift rule leaves a sale unassigned and says why. */
const OM_UNASSIGNED: Array<[string, string]> = [
  ['unscheduled', 'Unassigned: nobody on shift'],
  ['overlap', 'Unassigned: overlapping shifts'],
  ['departed', 'Unassigned: the agent on shift had left'],
];

const grossOf = (rows: SalarySale[]) => formatUsd(rows.reduce((t, s) => t + s.signedGross, 0));
const idsOf = (rows: SalarySale[]) => rows.map(s => s.saleId);

/** Every anomaly the ledger can detect, most urgent first. */
export function attentionLines(data: AllSalesResponse, rulings: DisputeDocument[]): AttentionLine[] {
  const { flags, names, unassigned } = data;
  const lines: AttentionLine[] = [];
  const add = (key: string, text: string, label: string, ids: string[]) => {
    if (ids.length > 0) lines.push({ key, text, target: { kind: 'rows', label, ids } });
  };
  const live = data.sales.filter(s => !s.removedAt);

  // The only disputes an admin must decide: claims on a sale nobody holds.
  for (const d of rulings) {
    lines.push({
      key: `ruling-${d.id}`,
      text: `${formatUsd(d.saleAmount)} claimed by ${d.createdByName || 'a former agent'} on a sale nobody holds. It needs your ruling`,
      target: { kind: 'ruling', dispute: d },
    });
  }

  if (flags.offSchedule.length > 0) {
    const off = new Set(flags.offSchedule);
    const unheld = live.filter(s => off.has(s.saleId) && !s.userId).length;
    lines.push({
      key: 'off-schedule',
      text: `${pluralise(flags.offSchedule.length, 'sale')} held by someone other than the agent on shift for that account${unheld ? ` (${unheld} unassigned)` : ''}`,
      target: { kind: 'view', view: 'off-schedule' },
    });
  }

  // BuddyX is retired, so this mapping can no longer be fixed: reassign them here.
  const unmapped = live.filter(s => s.unmappedChatterId && !s.userId);
  add('unmapped-chatter', `${pluralise(unmapped.length, 'BuddyX-era sale')}, ${grossOf(unmapped)}, came from a BuddyX chatter linked to no Bluu user. Assign them`, 'From an unlinked BuddyX chatter', idsOf(unmapped));

  const unheldOf = (kind: 'tip' | 'ppv') => idsOf(live.filter(s => !s.userId && !s.unmappedChatterId && s.kind === kind));
  if (unassigned.tips > 0) {
    lines.push({
      key: 'unassigned',
      text: `${pluralise(unassigned.tips, 'unassigned tip')}, ${formatUsd(unassigned.tipsGross)}${unassigned.claimed ? ` · ${unassigned.claimed} claimed, awaiting you` : ''}`,
      target: { kind: 'rows', label: 'Unassigned tips', ids: unheldOf('tip') },
    });
  }
  if (unassigned.ppv > 0) {
    lines.push({
      key: 'unassigned-ppv',
      text: `${pluralise(unassigned.ppv, 'unassigned PPV')}, ${formatUsd(unassigned.ppvGross)}, counting toward nobody`,
      target: { kind: 'rows', label: 'Unassigned PPVs', ids: unheldOf('ppv') },
    });
  }

  add('conflicts', `${pluralise(flags.attributionConflicts.length, 'moved sale')} the source has since credited to someone else. Bluu's assignment stands`, 'Source changed since the move', flags.attributionConflicts);
  add('stale-locks', `${pluralise(flags.staleLocks.length, 'sale')} still locked by a dispute that is already decided, so nobody can claim ${flags.staleLocks.length === 1 ? 'it' : 'them'}. Reassigning clears the lock`, 'Stale dispute locks', flags.staleLocks);
  add('duplicates', `${pluralise(flags.possibleDuplicates.length, 'sale')} share a creator, fan, time and amount with another row. Check for a double entry`, 'Possible duplicates', flags.possibleDuplicates);
  add('zero', `${pluralise(flags.zeroGross.length, 'sale')} with a $0.00 amount`, '$0 sales', flags.zeroGross);
  for (const holder of flags.archivedHolders) {
    lines.push({
      key: `archived-${holder.uid}`,
      text: `${pluralise(holder.count, 'sale')}, ${formatUsd(holder.gross)}, held by ${names[holder.uid] ?? 'an agent'}, who is archived`,
      target: { kind: 'rows', label: `Held by ${names[holder.uid] ?? 'an archived agent'}`, ids: idsOf(live.filter(s => s.userId === holder.uid)) },
    });
  }
  add('vanished', `${pluralise(flags.vanishedAfterFinalise.length, 'sale')} vanished from BuddyX inside a finalised month and still count`, 'Vanished after finalising', flags.vanishedAfterFinalise);

  const fromOnlyMonster = live.filter(s => s.source === 'onlymonster');
  for (const [why, label] of OM_UNASSIGNED) {
    const rows = fromOnlyMonster.filter(s => !s.userId && s.attributedBy === why);
    add(`om-${why}`, `${label}, ${pluralise(rows.length, 'sale')}, ${grossOf(rows)}`, label, idsOf(rows));
  }
  const pending = fromOnlyMonster.filter(s => statusClassOf(s.txStatus) === 'pending-return');
  add('om-pending-return', `${pluralise(pending.length, 'sale')} pending a return on OnlyFans, still counting`, 'Pending return', idsOf(pending));
  // `chargeback` is the status Bluu gives its own om-cb-* reversal rows, not an OnlyFans one.
  const unknown = fromOnlyMonster.filter(s => s.txStatus && s.txStatus !== 'chargeback' && statusClassOf(s.txStatus) === 'unknown');
  add('om-unknown-status', `${pluralise(unknown.length, 'sale')} with an OnlyFans status Bluu does not recognise, still counting`, 'Unknown status', idsOf(unknown));

  return lines;
}
