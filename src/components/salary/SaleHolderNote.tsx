'use client';

/**
 * Whether Bluu Backend holds a sale where BuddyX credits it — and, when not,
 * why. One component for the admin ledger (CA Admin → Sales) and the agent's
 * Sales Report, so the two can never describe the same row differently.
 *
 * Bluu Backend is the source of truth for sales: an approved dispute or an
 * admin reassignment moves a sale here, and no sync undoes it. That makes a
 * row that disagrees with BuddyX *normal*, not an error — but never silent.
 * The pill names the cause in words (`Moved by dispute`, `Reassigned by
 * admin`); the tooltip says who BuddyX credits, who Bluu holds it on, and that
 * pay follows Bluu.
 *
 * The sync itself credits a BuddyX sale to the agent the shift schedule had on
 * the account (`attributedBy: 'schedule'`), because BuddyX credits a PPV to its
 * sender. Such a row differs from BuddyX with no transfer at all; it gets a
 * quiet *Assigned by shift* note naming who BuddyX credits. A sale BuddyX
 * credits to someone who has left, with no single agent on shift, is held by
 * nobody (`attributedBy: 'departed'`) and says so: *Former agent in BuddyX*.
 *
 * `accent` is information (the row differs for a recorded reason), `warning` is
 * attention (the attribution has since moved a moved sale to someone else,
 * `attributionConflict`), and a move the attribution now agrees with is quiet.
 */
import { ArrowLeftRight, CalendarClock, UserX, type LucideIcon } from 'lucide-react';
import { Chip } from '@heroui/react';
import { statusClassOf } from '@/lib/onlymonster/classify';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import { Hint } from '@/components/Hint';

const INFO = 'accent';
const ATTENTION = 'warning';
const QUIET = 'default';

/** A uid as a reader should see it: "you" on their own report, "nobody" for no one. */
export function holderName(uid: string | null, names: Record<string, string>, viewerUid?: string | null): string {
  if (uid === null) return 'nobody';
  if (uid === viewerUid) return 'you';
  return names[uid] || 'another agent';
}

/** Who BuddyX credits a sale to — including a chatter not linked to any Bluu user. */
export function buddyxCreditName(sale: SalarySale, names: Record<string, string>, viewerUid?: string | null): string {
  if (sale.buddyxUserId === null && sale.unmappedChatterId) return `${sale.employeeName || 'a chatter'} (not linked to Bluu)`;
  const who = holderName(sale.buddyxUserId, names, viewerUid);
  return sale.attributedBy === 'departed' ? `${who} (no longer here)` : who;
}

/** Who the sync credits a sale to, said with why: the agent on shift, or BuddyX's chatter. */
export function sourceCreditName(sale: SalarySale, names: Record<string, string>, viewerUid?: string | null): string {
  if (sale.attributedBy !== 'schedule') return buddyxCreditName(sale, names, viewerUid);
  const who = holderName(sale.sourceUserId, names, viewerUid);
  return who === 'you' ? 'you, as you were on shift' : `${who}, who was on shift`;
}

export function SaleHolderNote({
  sale,
  names,
  viewerUid,
}: {
  sale: SalarySale;
  names: Record<string, string>;
  /** The agent whose report this is — they read "you" instead of their name. */
  viewerUid?: string | null;
}) {
  const buddyx = buddyxCreditName(sale, names, viewerUid);
  const held = holderName(sale.userId, names, viewerUid);

  // OnlyMonster rows (migration plan §5.8): credited by the shift schedule alone (D2).
  // OnlyMonster has no per-sale chatter, so there is no "source credits" to compare.
  if (sale.source === 'onlymonster') return <OnlyMonsterNote sale={sale} names={names} viewerUid={viewerUid} held={held} />;

  if (!sale.transfer && sale.matchesSource) {
    if (sale.attributedBy === 'departed') {
      return (
        <Pill tone={QUIET} pill="Former agent in BuddyX" icon={UserX}>
          BuddyX credits {buddyx}, so it isn’t credited to them, and no single agent was on shift on this account. It counts toward
          nobody until an admin assigns it.
        </Pill>
      );
    }
    if (sale.attributedBy !== 'schedule') return null;
    const why = sale.kind === 'ppv' ? 'BuddyX gives a PPV to whoever sent it' : 'BuddyX’s own shift record differs from the schedule';
    return (
      <Pill tone={QUIET} pill="Assigned by shift" icon={CalendarClock}>
        {held === 'you' ? 'You were' : `${held} was`} on shift on this account, so it’s credited to {held}. BuddyX credits {buddyx} —{' '}
        {why}. Pay follows the shift.
      </Pill>
    );
  }

  const credited = sourceCreditName(sale, names, viewerUid);
  const sourceLabel = sale.attributedBy === 'schedule' ? 'Schedule' : 'BuddyX';
  let label = 'Moved by dispute';
  let because = 'An approved dispute moved it.';
  if (sale.assignment === 'admin') {
    const admin = (sale.transfer && names[sale.transfer.approvedBy]) || 'An admin';
    label = 'Reassigned by admin';
    because = `${admin} reassigned it${sale.transfer?.reason ? `: “${sale.transfer.reason}”` : ''}.`;
  }

  if (sale.attributionConflict) {
    return (
      <Pill tone={ATTENTION} pill={`${label} · ${sourceLabel} changed since`}>
        {because} It has since been credited to {credited}. Bluu Backend still holds it on {held} — pay follows Bluu Backend.
      </Pill>
    );
  }
  if (sale.matchesSource) {
    return (
      <Pill tone={QUIET} pill={`${label} · ${sourceLabel} agrees`}>
        {because} It is now credited to {credited} too.
      </Pill>
    );
  }
  return (
    <Pill tone={INFO} pill={label}>
      {sale.attributedBy === 'schedule'
        ? `Credited to ${credited} (BuddyX credits ${buddyx}).`
        : `Doesn’t match BuddyX, which credits ${buddyx}.`}{' '}
      Bluu Backend holds it on {held}. {because} Pay follows Bluu Backend.
    </Pill>
  );
}

const UNASSIGNED_NOTE: Record<string, { pill: string; why: string }> = {
  unscheduled: { pill: 'Nobody on shift', why: 'Nobody was scheduled on this account at that moment' },
  overlap: { pill: 'Overlapping shifts', why: 'More than one agent was scheduled on this account at that moment' },
  departed: { pill: 'Agent had left', why: 'The only agent scheduled had already left' },
};

function OnlyMonsterNote({
  sale,
  names,
  viewerUid,
  held,
}: {
  sale: SalarySale;
  names: Record<string, string>;
  viewerUid?: string | null;
  held: string;
}) {
  const pending = statusClassOf(sale.txStatus) === 'pending-return';
  if (!sale.transfer) {
    const u = UNASSIGNED_NOTE[sale.attributedBy];
    if (u && !sale.userId) {
      const candidates = (sale.scheduledUids ?? []).map(uid => holderName(uid, names, viewerUid));
      return (
        <Pill tone={ATTENTION} pill={u.pill} icon={UserX}>
          {u.why}
          {candidates.length ? ` (${candidates.join(', ')})` : ''}, so the strict shift rule credits nobody. It counts toward nobody until an admin assigns it
          or a dispute moves it.
        </Pill>
      );
    }
    if (pending) {
      return (
        <Pill tone={ATTENTION} pill="Pending return" icon={CalendarClock}>
          OnlyFans shows this sale as pending a return. It still counts; if the return completes it will be removed.
        </Pill>
      );
    }
    return null;
  }
  const scheduled = sale.sourceUserId ? holderName(sale.sourceUserId, names, viewerUid) : 'nobody';
  const label = sale.assignment === 'admin' ? 'Reassigned by admin' : 'Moved by dispute';
  return (
    <Pill tone={sale.attributionConflict ? ATTENTION : INFO} pill={sale.attributionConflict ? `${label} · Schedule changed since` : label}>
      The shift schedule credits {scheduled}. Bluu Backend holds it on {held}. Pay follows Bluu Backend.
    </Pill>
  );
}

function Pill({
  tone,
  pill,
  icon: Icon = ArrowLeftRight,
  children,
}: {
  tone: 'accent' | 'warning' | 'default';
  pill: string;
  /** ⇄ for a move; a calendar for a credit the shift schedule made, which moved nothing. */
  icon?: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <Hint hint={children}>
      <Chip size="sm" variant="soft" color={tone}><Icon className="size-3" aria-hidden /> {pill}</Chip>
    </Hint>
  );
}
