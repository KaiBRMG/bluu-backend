'use client';

import { useMemo } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAssignableAccounts } from '@/hooks/useCreators';
import { ACCOUNT_PLATFORM_LABEL, type AccountPlatform } from '@/lib/creators/accountPlatform';
import { fanPlatformOf, type FanPlatform } from '@/lib/fans/fanIdentity';
import type { Creator } from '@/lib/campaignTracking';

/**
 * Which of a creator's accounts a new custom or campaign is for.
 *
 * Every entry is filed under the **parent creator** (`creatorID`), but the fan
 * lives on a platform: a Fansly fan's profile is a Fansly link and joins the
 * Fansly side of the fan base. So once the creator is picked:
 *
 * - **One account** (no sub-accounts — Leo, whose only account is on Fansly):
 *   nothing to choose. The account is the creator, and the fan step is ready
 *   for that platform's profile at once.
 * - **Several** (Cole on OnlyFans, Cole (Fansly), Cole (JFF)): the account must
 *   be chosen, the creator's own included. There is no default — a custom put
 *   on the wrong account files the fan under the wrong platform.
 *
 * The server re-checks the account belongs to the creator and reads its
 * platform itself (`resolveCustomAccount`).
 */

export interface WizardAccount {
  /** The creator and its live sub-accounts, creator first. Empty until a creator is picked. */
  accounts: Creator[];
  /** The account the entry is for — `null` until one is chosen (or there is no creator yet). */
  account: Creator | null;
  /** True when the creator has sub-accounts, so the account must be chosen. */
  needsChoice: boolean;
  /** The fan platform of the chosen account. `null` for an account on `other` (no fan base); `undefined` with no account yet. */
  platform: FanPlatform | null | undefined;
}

export function useWizardAccount(creatorId: string, chosenAccountId: string): WizardAccount {
  const all = useAssignableAccounts();
  return useMemo(() => {
    if (!creatorId) return { accounts: [], account: null, needsChoice: false, platform: undefined };
    const accounts = all.filter(a => a.creatorID === creatorId || a.parentCreatorId === creatorId);
    const needsChoice = accounts.length > 1;
    const account = needsChoice ? accounts.find(a => a.creatorID === chosenAccountId) ?? null : accounts[0] ?? null;
    return { accounts, account, needsChoice, platform: account ? fanPlatformOf(account.platform) : undefined };
  }, [all, creatorId, chosenAccountId]);
}

/** The account a row stands for — "OnlyFans", with the account's own name beside it. */
function platformLabel(platform: AccountPlatform | undefined): string {
  return ACCOUNT_PLATFORM_LABEL[platform ?? 'onlyfans'];
}

/** Renders nothing unless the creator has more than one account. */
export function CustomAccountField({
  wizard,
  value,
  onChange,
}: {
  wizard: WizardAccount;
  value: string;
  onChange: (accountId: string) => void;
}) {
  if (!wizard.needsChoice) return null;
  return (
    <div>
      <label htmlFor="custom-account" className="mb-1 block text-xs text-zinc-400">Account</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          id="custom-account"
          aria-describedby="custom-account-help"
          className="w-full rounded-lg bg-zinc-800 border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700/60"
        >
          <SelectValue placeholder="Select account..." />
        </SelectTrigger>
        <SelectContent>
          {wizard.accounts.map(a => (
            <SelectItem key={a.creatorID} value={a.creatorID}>
              {platformLabel(a.platform)}
              <span className="text-zinc-400">{a.stageName}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id="custom-account-help" className="mt-1 text-[11px] text-zinc-400">
        Where the fan is. Their profile link must be on this account’s platform.
      </p>
    </div>
  );
}

/** Worth a confirm-step row: the account was chosen, or it is not on OnlyFans. */
export function showAccountSummary(wizard: WizardAccount): boolean {
  return wizard.needsChoice || (wizard.account?.platform ?? 'onlyfans') !== 'onlyfans';
}

/** The confirm-step label for an account: "Fansly · Cole (Fansly)". */
export function accountSummary(account: Creator | null): string | null {
  return account ? `${platformLabel(account.platform)} · ${account.stageName}` : null;
}
