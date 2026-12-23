'use client';

import { Description, Switch } from '@heroui/react';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { isBonusAccountType } from '@/types/firestore';
import type { SmmTier } from '@/types/firestore';

/** Tier is required for a bonus account and forbidden for anything else. */
export function tierError(type: string[], tier: SmmTier | null): string | null {
  if (!isBonusAccountType(type)) return null;
  return tier ? null : 'Bonus accounts must have a tier.';
}

export const TIER_OPTIONS = [{ value: '1', label: 'Tier 1' }, { value: '2', label: 'Tier 2' }];

/**
 * The tier control, shared by Add Account and the account edit dialog. Tier is
 * meaningless off a bonus account (it only drives bonus payouts), so it is
 * greyed out until 'Bonus' is one of the account's types — and required once
 * it is.
 */
export function TierField({ type, tier, onChange }: {
  type: string[];
  tier: SmmTier | null;
  onChange: (tier: SmmTier | null) => void;
}) {
  const bonus = isBonusAccountType(type);
  const error = tierError(type, tier);

  return (
    <div className="flex flex-col gap-1.5">
      <OptionSelect
        label="Tier"
        value={tier ? String(tier) : ''}
        options={TIER_OPTIONS}
        onChange={v => onChange(Number(v) as SmmTier)}
        placeholder={bonus ? 'Select tier' : 'No tier'}
        isDisabled={!bonus}
        isInvalid={!!error}
      />
      {!bonus
        ? <p className="text-xs text-muted">Only bonus accounts can have a tier, set this in Type</p>
        : error && <p className="text-xs text-danger-soft-foreground">{error}</p>}
    </div>
  );
}

/** "Viral Account" toggle — shared by Add Account and the account edit dialog. */
export function ViralAccountField({ value, onChange }: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Switch isSelected={value} onChange={onChange} className="flex-col items-start gap-1">
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        Viral Account
      </Switch.Content>
      <Description>Set to true if this an account that SMMs may use to copy viral posts from for bonus</Description>
    </Switch>
  );
}
