'use client';

import { memo } from 'react';
import { Button, Checkbox, Chip, type ChipProps } from '@heroui/react';
import { Button as TextButton } from 'react-aria-components';
import { AttrChip, BasisTag, FanLabel, LEDGER_NET_NOTE } from '@/components/analytics/analyticsUi';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { OUTCOME_LABEL } from '@/components/disputes/disputeStatus';
import { PersonLabel } from '@/components/people/PersonLabel';
import { HintedLabel } from '@/components/Hint';
import { holderName, SaleHolderNote } from '@/components/salary/SaleHolderNote';
import { PlainTable } from '@/components/tables/PlainTable';
import { useCanOpenFanReports } from '@/hooks/useCanOpenFanReports';
import type { SaleDisputeMark, SaleDisputeOutcome } from '@/lib/disputes/disputeRules';
import { round2 } from '@/lib/salary/salaryEngine';
import { formatSaleDateTime, formatUsd, pluralise, signedMoneyClass } from '@/lib/salary/salaryFormat';
import { saleTypeLabel, SOURCE_NAME } from '@/lib/salary/saleTypes';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import type { ScheduleMatch } from '@/lib/salary/scheduleMatch';
import { cn } from '@/lib/utils';
import { movable, scheduleTarget, type AllSalesResponse } from './salesLedger';

const OUTCOME_COLOR: Record<SaleDisputeOutcome, ChipProps['color']> = {
  open: 'warning',
  moved: 'success',
  skipped: 'warning',
  reverted: 'default',
  declined: 'danger',
  overturned: 'danger',
  rejected: 'danger',
};

/**
 * One page of the ledger. An off-schedule row carries its own fix; every other correction is Reassign.
 * Memoised: typing in the search box must not redraw fifty rows.
 */
export const LedgerTable = memo(function LedgerTable({ rows, data, staleLocks, picked, onPick, showDispute, openingDispute, moving, timezone, onOpenClaim, onMoveToSchedule, onReassign }: {
  rows: SalarySale[];
  data: AllSalesResponse;
  staleLocks: Set<string>;
  picked: Set<string>;
  onPick: (ids: Set<string>) => void;
  /** The Disputed view only; elsewhere the row's "Disputed" tag is enough. */
  showDispute: boolean;
  openingDispute: string | null;
  /** The sale being moved onto the schedule right now. */
  moving: string | null;
  timezone: string;
  onOpenClaim: (disputeId: string) => void;
  onMoveToSchedule: (sale: SalarySale) => void;
  onReassign: (sale: SalarySale) => void;
}) {
  const fanReports = useCanOpenFanReports();
  const { names, schedule, flags } = data;
  const duplicates = new Set(flags.possibleDuplicates);
  const zero = new Set(flags.zeroGross);
  const selectable = rows.filter(s => movable(s, staleLocks));
  const selectedCount = selectable.filter(s => picked.has(s.saleId)).length;
  const allPicked = selectable.length > 0 && selectedCount === selectable.length;

  const toggle = (saleId: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(saleId);
    else next.delete(saleId);
    onPick(next);
  };

  return (
    <PlainTable aria-label="All sales" className="[&_td]:px-3 [&_td]:py-2 [&_th]:px-3">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column w-10">
            <RowCheckbox
              label={allPicked ? 'Clear selection' : 'Select every movable sale on this page'}
              isSelected={allPicked}
              isIndeterminate={selectedCount > 0 && !allPicked}
              isDisabled={selectable.length === 0}
              onChange={on => onPick(on ? new Set(selectable.map(s => s.saleId)) : new Set())}
            />
          </th>
          <th scope="col" className="table__column">When</th>
          {/* Early in the row, so the money is never what scrolls out of sight. */}
          <th scope="col" className="table__column text-right">
            <span className="inline-flex gap-1"><BasisTag basis="gross" /><BasisTag basis="net" note={LEDGER_NET_NOTE} /></span>
          </th>
          <th scope="col" className="table__column">Creator</th>
          <th scope="col" className="table__column whitespace-nowrap">Held by</th>
          {showDispute && (
            <th scope="col" className="table__column"><HintedLabel label="Dispute" hint="The latest claim on this sale and what it did here" /></th>
          )}
          <th scope="col" className="table__column whitespace-nowrap">
            <HintedLabel label="On shift" hint="Who the shift schedule had on this account at the time of sale" />
          </th>
          <th scope="col" className="table__column">Fan</th>
          <th scope="col" className="table__column">Type</th>
          {/* Pinned, so Reassign stays in reach where the table scrolls sideways. */}
          <th scope="col" data-pin="end" className="table__column"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody className="table__body">
        {rows.map(sale => {
          const canMove = movable(sale, staleLocks);
          const isPicked = canMove && picked.has(sale.saleId);
          const target = canMove ? scheduleTarget(sale, schedule) : null;
          const mark = data.disputes[sale.saleId];
          const gross = formatUsd(sale.signedGross);
          return (
            <tr key={sale.saleId} title={`Sale ${sale.saleId}`} className={cn('table__row', isPicked && '[&>td]:bg-[color-mix(in_oklab,var(--accent)_16%,var(--surface))]')}>
              <td className="table__cell">
                {canMove && (
                  <RowCheckbox
                    label={`Select the ${gross} sale from ${formatSaleDateTime(sale.occurredAt, timezone)}`}
                    isSelected={isPicked}
                    onChange={on => toggle(sale.saleId, on)}
                  />
                )}
              </td>
              <td className="table__cell whitespace-nowrap tabular-nums text-muted">{formatSaleDateTime(sale.occurredAt, timezone)}</td>
              <td className={cn('table__cell whitespace-nowrap text-right tabular-nums', sale.removedAt && 'text-muted line-through')}>
                <span className={cn('block', !sale.removedAt && signedMoneyClass(sale.signedGross))}>{gross}</span>
                {/* The engine's own formula, at the rate the server sent. */}
                <span className="block text-xs text-muted">{formatUsd(round2(sale.signedGross * (1 - data.deductionRate)))}</span>
              </td>
              <td className="table__cell max-w-44">
                {sale.creatorId ? <CreatorChip creatorId={sale.creatorId} name={sale.creatorName || undefined} size="xs" /> : sale.creatorName || '—'}
              </td>
              <td className="table__cell max-w-44">
                <div className="flex flex-col items-start gap-1">
                  {sale.userId ? <PersonLabel name={names[sale.userId] ?? ''} className="max-w-full" /> : <span className="text-muted">Unassigned</span>}
                  <SaleHolderNote sale={sale} names={names} />
                </div>
              </td>
              {showDispute && (
                <td className="table__cell min-w-44 max-w-56">
                  {mark ? <Outcome mark={mark} names={names} opening={openingDispute === mark.disputeId} onOpen={() => onOpenClaim(mark.disputeId)} /> : '—'}
                </td>
              )}
              <td className="table__cell max-w-44">
                <OnShift match={schedule[sale.saleId]} names={names} />
                {target && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-1.5"
                    isPending={moving === sale.saleId}
                    isDisabled={moving !== null && moving !== sale.saleId}
                    onPress={() => onMoveToSchedule(sale)}
                    aria-label={`Move this ${gross} sale to ${holderName(target, names)}, who was on shift for the account`}
                  >
                    Move here
                  </Button>
                )}
              </td>
              <td className="table__cell max-w-36"><FanLabel name={sale.fanName} fanId={sale.fanId} className="block" linkToReport={fanReports} /></td>
              <td className="table__cell">
                <div className="flex min-w-28 flex-wrap items-center gap-1.5 text-xs">
                  <AttrChip>{saleTypeLabel(sale.type)}</AttrChip>
                  {(data.spansCutover || sale.source === 'onlymonster') && <AttrChip>{SOURCE_NAME[sale.source]}</AttrChip>}
                  {sale.status === 'reverse' && <span className="text-danger-soft-foreground">Reversed</span>}
                  {sale.disputeId && !showDispute && (
                    staleLocks.has(sale.saleId) ? <span className="text-warning">Locked by a decided dispute</span> : <span>Disputed</span>
                  )}
                  {duplicates.has(sale.saleId) && <span className="text-warning">Possible duplicate</span>}
                  {zero.has(sale.saleId) && <span className="text-warning">$0</span>}
                  {sale.vanishedAfterFinalise && <span className="text-warning">Gone from BuddyX after finalising</span>}
                  {sale.removedAt && (
                    <span className="text-muted">Removed {formatSaleDateTime(sale.removedAt, timezone)}: no longer in {SOURCE_NAME[sale.source]}</span>
                  )}
                </div>
              </td>
              <td data-pin="end" className="table__cell text-right">
                {!sale.removedAt && (canMove
                  ? <Button size="sm" variant="ghost" onPress={() => onReassign(sale)}>{sale.userId ? 'Reassign' : 'Assign'}</Button>
                  // Said in words: a disabled button cannot be focused to ask why.
                  : <span className="whitespace-nowrap text-xs text-muted">Open dispute</span>)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </PlainTable>
  );
});

function RowCheckbox({ label, ...props }: {
  label: string;
  isSelected: boolean;
  isIndeterminate?: boolean;
  isDisabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Checkbox aria-label={label} variant="secondary" {...props}>
      <Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control></Checkbox.Content>
    </Checkbox>
  );
}

/** What the latest claim on this sale did here; the chip opens the claim. */
function Outcome({ mark, names, opening, onOpen }: {
  mark: SaleDisputeMark;
  names: Record<string, string>;
  opening: boolean;
  onOpen: () => void;
}) {
  const filer = names[mark.filedBy] || 'a former agent';
  const from = mark.claimedFrom ? names[mark.claimedFrom] || 'a former agent' : 'nobody';
  return (
    <div className="flex flex-col items-start gap-1 text-xs text-muted">
      <TextButton
        onPress={onOpen}
        isDisabled={opening}
        aria-label={`${OUTCOME_LABEL[mark.outcome]}: open the claim ${filer} filed`}
        className="cursor-pointer rounded-full outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
      >
        <Chip size="sm" variant="soft" color={OUTCOME_COLOR[mark.outcome]}>{opening ? 'Opening…' : OUTCOME_LABEL[mark.outcome]}</Chip>
      </TextButton>
      <span>
        {filer} claimed it from {from}
        {mark.earlier > 0 && <> · {pluralise(mark.earlier, 'earlier claim')}</>}
      </span>
      {mark.skipReason && <span className="text-warning">Not moved: {mark.skipReason}</span>}
    </div>
  );
}

/** The shift schedule's answer for one row, read across from *Held by*. */
function OnShift({ match, names }: { match: ScheduleMatch | undefined; names: Record<string, string> }) {
  if (!match) {
    return (
      <span className="text-muted" title="Nobody was scheduled on this account at the time of sale">
        <span aria-hidden>—</span><span className="sr-only">Nobody scheduled</span>
      </span>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="max-w-full truncate">{match.scheduled.map(uid => holderName(uid, names)).join(', ')}</span>
      {match.differs && <Chip size="sm" variant="soft" color="warning">Off schedule</Chip>}
    </div>
  );
}
