'use client';

import { Chip } from '@heroui/react';
import { cn } from '@/lib/utils';
import { SMM_BONUS_TYPE, SMM_STATUS_QUALIFIED } from '@/types/firestore';
import type { SmmAccount, SmmAccountStatus, SmmAdminApproval, SmmNetwork, SmmSubmissionStatus, SmmTier } from '@/types/firestore';

/** Emoji shown inline next to a tiered account's name — right of the name. */
export const TIER_EMOJI: Record<SmmTier, string> = { 1: '1️⃣', 2: '2️⃣' };
/** Emoji shown inline next to a viral-bonus account's name — left of the name. */
export const VIRAL_EMOJI = '🔥';

/** Plain-text "🔥 Name" for read-only contexts (dialog titles, table cells, select
 * items) — never use on an editable name input, it would corrupt the saved value. */
export function accountDisplayName(account: Pick<SmmAccount, 'accountName' | 'isViralBonus'>): string {
  return account.isViralBonus ? `${VIRAL_EMOJI} ${account.accountName}` : account.accountName;
}

/** Color-coding shared across the SMM tables so each network reads at a glance. */
const NETWORK_COLORS = {
  'Inhouse': 'accent',
  'X Managed': 'success',
  'Twink': 'warning',
  'Other': 'default',
} as const satisfies Record<SmmNetwork, string>;

export function NetworkBadge({ network }: { network: SmmNetwork }) {
  return <Chip size="sm" variant="soft" color={NETWORK_COLORS[network]}><Chip.Label>{network}</Chip.Label></Chip>;
}

export function TypeBadges({ type, className }: { type: string[]; className?: string }) {
  if (type.length === 0) return null;
  return (
    <span className={cn('flex flex-wrap gap-1', className)}>
      {type.map(t => (
        <Chip key={t} size="sm" variant="soft" color={t === SMM_BONUS_TYPE ? 'success' : 'default'}>
          <Chip.Label>{t}</Chip.Label>
        </Chip>
      ))}
    </span>
  );
}

export function TierBadge({ tier }: { tier: SmmTier }) {
  return (
    <Chip size="sm" variant="soft" color={tier === 1 ? 'warning' : 'default'}>
      <Chip.Label>Tier {tier}</Chip.Label>
    </Chip>
  );
}

export function AccountStatusBadge({ status }: { status: SmmAccountStatus }) {
  return (
    <Chip size="sm" variant="soft" color={status === 'active' ? 'success' : 'default'}>
      <Chip.Label>{status === 'active' ? 'Active' : 'Inactive'}</Chip.Label>
    </Chip>
  );
}

const APPROVALS = {
  pending: ['Pending', 'default'],
  approved: ['Approved', 'success'],
  rejected: ['Rejected', 'danger'],
} as const satisfies Record<SmmAdminApproval, readonly [string, string]>;

export function ApprovalBadge({ value }: { value: SmmAdminApproval }) {
  const [label, color] = APPROVALS[value];
  return <Chip size="sm" variant="soft" color={color}><Chip.Label>{label}</Chip.Label></Chip>;
}

/** The status string carries its own emoji (✅/❌) — colour only. */
export function SubmissionStatusBadge({ status }: { status: SmmSubmissionStatus }) {
  return (
    <Chip size="sm" variant="soft" color={status === SMM_STATUS_QUALIFIED ? 'success' : 'danger'} className="whitespace-nowrap">
      <Chip.Label>{status}</Chip.Label>
    </Chip>
  );
}
