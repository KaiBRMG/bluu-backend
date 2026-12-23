'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { platformLabel, type WizardAccount } from './wizardAccount';

export { accountSummary, showAccountSummary, useWizardAccount } from './wizardAccount';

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
