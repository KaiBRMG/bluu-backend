'use client';

import { X } from 'lucide-react';
import { Autocomplete, Button, EmptyState, Label, ListBox, SearchField, useFilter, type Key } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { useAssignableAccounts, useCreatorMap } from '@/hooks/useCreators';
import { formatUsd } from '@/lib/salary/salaryFormat';
import { splitShiftAccounts } from '@/lib/salary/shiftAccounts';
import { cn } from '@/lib/utils';

const PAY_BASIS = [{ value: 'regular', label: 'Regular' }, { value: 'overtime', label: 'Overtime' }] as const;

/**
 * Which creator accounts a shift covers.
 *
 * This field is not scheduling metadata — **the number of chips here sets the
 * agent's hourly wage for that day**. That is why the rate is shown live under
 * the picker rather than left implicit: an admin adding a fourth account is
 * giving someone a raise for that shift, and should see it happen.
 *
 * ## Sub-accounts are peers, and the list says so
 *
 * A creator's secondary accounts ("Cole (Fansly)") are listed **as their own
 * rows**, indented under the parent. One agent can be assigned Cole and another
 * Cole (Fansly); each row is one account and counts once toward whoever holds
 * it. The indent is grouping, not hierarchy of importance — nothing about
 * selecting a parent selects its children, because they are genuinely separate
 * assignments.
 *
 * Searching matches the full name ("Cole (Fansly)") *and* the parent's, so
 * typing "cole" surfaces the whole family.
 *
 * ## Regular vs overtime, per account
 *
 * The same shift can hold both. An agent who works three accounts and picks up
 * two more *inside those same hours* is still paid the three-account rate — they
 * keep the sales, not a raise (ca-salary.md §6). Before this control existed the
 * only way to record that was the coverage board's zero-wage shift, so an admin
 * adding the accounts by hand here silently moved the agent from $3.50 to
 * $5.50/hour.
 *
 * Each selected account therefore carries a two-state toggle, and the line
 * beneath restates the rate from the **paid** count only. The toggle is a
 * segmented pair rather than a checkbox because neither state is the absence of
 * the other — "regular" is a claim about pay, and an admin should be reading it,
 * not inferring it from an unticked box.
 */

interface CreatorAssignmentFieldProps {
  value: string[];
  onChange: (creatorIds: string[]) => void;
  /** The subset of `value` worked as overtime. Whether they pay depends on the rest of the shift — see `splitShiftAccounts`. */
  overtimeValue: string[];
  onOvertimeChange: (creatorIds: string[]) => void;
  /** Account count → $/hour, from the salary config. Omit to hide the rate line. */
  wageTiers?: Record<number, number>;
  /** Soft cap from the roster rules; exceeding it warns rather than blocks. */
  maxAccounts?: number;
  /**
   * False for a shift that pays no hourly wage at all — in-shift cover created
   * from the Coverage board. The rate line must not quote a figure there: the
   * accounts are real and the rate is zero, and the two together read as a
   * promise the payslip will not keep.
   */
  paysWage?: boolean;
}

/** The $/hour tier for an account count, clamped to the tiers that exist. */
function rateFor(count: number, tiers: Record<number, number>): number | null {
  const counts = Object.keys(tiers).map(Number).sort((a, b) => a - b);
  if (counts.length === 0) return null;
  const tier = counts.findLast(c => c <= count) ?? counts[0];
  return tiers[tier];
}

export function CreatorAssignmentField({
  value,
  onChange,
  overtimeValue,
  onOvertimeChange,
  wageTiers,
  maxAccounts = 5,
  paysWage = true,
}: CreatorAssignmentFieldProps) {
  const accounts = useAssignableAccounts();
  // Names for what is already assigned come from the full index: a shift worked
  // before its creator was archived still holds that account, and still pays on it.
  const byId = useCreatorMap();
  const { contains } = useFilter({ sensitivity: 'base' });

  // The count that sets the rate. Normally the assignment minus the overtime
  // accounts — but a shift that is *entirely* overtime is an overtime shift and
  // pays on all of it, so the marking there is only telling the agent what kind
  // of shift they are looking at. One helper, shared with the engine.
  const split = splitShiftAccounts(value, overtimeValue);
  const paidCount = split.paidIds.length;
  const overtimeCount = split.overtimeIds.length;
  const rate = wageTiers && paidCount > 0 ? rateFor(paidCount, wageTiers) : null;

  const assign = (next: string[]) => {
    onChange(next);
    // Removing an account removes its overtime mark with it. The server
    // intersects anyway, but a ghost here would make the rate line disagree
    // with what saving actually produces.
    onOvertimeChange(overtimeValue.filter(id => next.includes(id)));
  };

  const changeSelection = (keys: Key | Key[] | null) => {
    const chosen = new Set((keys ?? []) as string[]);
    const listed = new Set(accounts.map(a => a.creatorID));
    // An assigned account that is no longer offered (archived) stays until it is
    // removed by hand; the order already on the shift is kept.
    const kept = value.filter(id => chosen.has(id) || !listed.has(id));
    assign([...kept, ...[...chosen].filter(id => !value.includes(id))]);
  };

  const overCap = value.length > maxAccounts;

  return (
    <div className="flex flex-col gap-2">
      <Autocomplete
        fullWidth
        variant="secondary"
        selectionMode="multiple"
        value={value}
        onChange={changeSelection}
      >
        <Label>Creator accounts</Label>
        <Autocomplete.Trigger>
          <span className={cn('min-w-0 flex-1 truncate text-left text-sm', value.length === 0 && 'text-muted')}>
            {value.length === 0 ? 'None assigned' : `${value.length} account${value.length === 1 ? '' : 's'}`}
          </span>
          <Autocomplete.Indicator />
        </Autocomplete.Trigger>
        <Autocomplete.Popover>
          <Autocomplete.Filter filter={contains}>
            <SearchField autoFocus aria-label="Search accounts" name="search" variant="secondary">
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder="Search accounts…" />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>
            <ListBox className="max-h-72 overflow-y-auto" renderEmptyState={() => <EmptyState>No accounts found.</EmptyState>}>
              {accounts.map(account => (
                <ListBox.Item
                  key={account.creatorID}
                  id={account.creatorID}
                  // Both names, so "cole" finds Cole and Cole (Fansly).
                  textValue={`${account.stageName} ${account.parentStageName ?? ''}`}
                  className={cn(account.isSubAccount && 'pl-8')}
                >
                  <CreatorChip
                    creatorId={account.creatorID}
                    name={account.stageName}
                    photoURL={account.photoThumb ?? account.photoURL}
                    className="bg-transparent pr-0"
                  />
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Autocomplete.Filter>
        </Autocomplete.Popover>
      </Autocomplete>

      {value.length > 0 && (
        <ul className="flex flex-col gap-1">
          {value.map(id => {
            const isOvertime = overtimeValue.includes(id);
            const name = byId.get(id)?.stageName ?? id;
            return (
              <li key={id} className="flex items-center gap-2 rounded-xl bg-surface-secondary px-2 py-1">
                <CreatorChip creatorId={id} overtime={isOvertime && paysWage} className="min-w-0 bg-transparent pr-0" />
                {byId.get(id)?.isArchived === true && <span className="shrink-0 text-xs text-muted">Archived</span>}
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  {/* Two buttons, not a checkbox: "regular" is a claim about pay, and
                      it should be read rather than inferred from an empty box. Absent
                      on a zero-wage cover shift, where neither setting can change
                      anything. */}
                  {paysWage && (
                    <Segmented
                      size="sm"
                      aria-label={`Pay basis for ${name}`}
                      value={isOvertime ? 'overtime' : 'regular'}
                      options={PAY_BASIS}
                      onChange={next => onOvertimeChange(next === 'overtime'
                        ? [...overtimeValue, id]
                        : overtimeValue.filter(x => x !== id))}
                    />
                  )}
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${name}`}
                    onPress={() => assign(value.filter(x => x !== id))}
                  >
                    <X className="size-4" />
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {/* The consequence, stated. This field pays money. */}
      <p className={cn('text-xs', overCap ? 'text-warning-soft-foreground' : 'text-muted')}>
        {!paysWage ? (
          // A cover shift assigned from the board. It carries accounts and pays
          // no hours by design, so quoting a rate here — which this line did —
          // describes a payment that will never be made.
          <span className="text-warning-soft-foreground">
            In-shift cover: worked inside a shift that is already being paid for. No hourly wage and no rate,
            whatever is assigned here — the agent keeps the sales only.
          </span>
        ) : value.length === 0 ? (
          <>No accounts means no hourly pay for this shift — only commission on any sales.</>
        ) : split.isFullyOvertime ? (
          // Every account marked: an overtime shift, which pays on all of them.
          // Stated rather than left to inference, because the mixed case one
          // account away subtracts instead — and an admin needs to know which
          // side of that line they are on before they save.
          <>
            {rate !== null && (
              <>
                Overtime shift — pays{' '}
                <span className="tabular-nums text-foreground">{formatUsd(rate)}/hour</span> on all{' '}
                {value.length} account{value.length === 1 ? '' : 's'}.
              </>
            )}{' '}
            <span className="text-warning-soft-foreground">
              Add a regular account and the overtime ones stop counting toward the rate.
            </span>
          </>
        ) : (
          <>
            {rate !== null && (
              <>
                Pays <span className="tabular-nums text-foreground">{formatUsd(rate)}/hour</span> for this shift
                {overtimeCount > 0 && <> on {paidCount} regular account{paidCount === 1 ? '' : 's'}</>}.
              </>
            )}
            {overtimeCount > 0 && (
              <>
                {' '}
                <span className="text-warning-soft-foreground">
                  {overtimeCount} overtime account{overtimeCount === 1 ? '' : 's'}
                </span>{' '}
                worked inside these same hours — the agent keeps the sales, the rate does not move.
              </>
            )}
            {overCap && (
              <>
                {' '}
                {value.length} accounts is over the {maxAccounts}-account limit for a shift.
              </>
            )}
          </>
        )}
      </p>
    </div>
  );
}
