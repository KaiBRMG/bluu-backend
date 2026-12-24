'use client';

import { memo } from 'react';
import { Button, Card, Disclosure } from '@heroui/react';
import { AccountAvatar } from './growthUi';
import type { GrowthAccount } from '@/types/firestore';

/**
 * Accounts the schedule has given up on, closed until someone wants them: they
 * are a clean-up list, not news. Each opens its drawer, which can try the
 * account again or stop tracking it.
 */
export const UnreadableAccounts = memo(function UnreadableAccounts({ accounts, onOpen }: {
  accounts: GrowthAccount[];
  onOpen: (account: GrowthAccount) => void;
}) {
  if (accounts.length === 0) return null;

  return (
    <Card>
      <Disclosure>
        <Disclosure.Heading>
          <Disclosure.Trigger className="flex w-full items-center gap-3 rounded-xl text-left">
            <span className="flex flex-col">
              <span className="text-sm leading-6 font-medium text-foreground">
                Cannot be read <span className="font-normal tabular-nums text-muted">{accounts.length}</span>
              </span>
              <span className="text-sm leading-5 font-normal text-muted">Consider removing them</span>
            </span>
            <Disclosure.Indicator />
          </Disclosure.Trigger>
        </Disclosure.Heading>
        {/* The panel clips, so the inset leaves room for the buttons' focus rings. */}
        <Disclosure.Content className="-mx-1">
          <Disclosure.Body className="px-1 pt-3 pb-1">
            <ul className="flex flex-wrap items-center gap-2">
              {accounts.map((account) => (
                <li key={account.id}>
                  <Button size="sm" variant="secondary" onPress={() => onOpen(account)}>
                    <AccountAvatar account={account} className="size-5 text-[9px]" />
                    @{account.handle}
                  </Button>
                </li>
              ))}
            </ul>
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </Card>
  );
});
