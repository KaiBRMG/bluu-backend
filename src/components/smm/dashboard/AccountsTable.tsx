'use client';

import { ExternalLinkIcon, UsersIcon } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { TIER_EMOJI, TypeBadges, accountDisplayName } from '@/components/smm/shared/badges';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import type { SmmAccount } from '@/types/firestore';

/** The caller's assigned accounts. The name opens the account; the arrow opens its X profile. */
export function AccountsTable({ accounts, loading, onOpen }: {
  accounts: SmmAccount[];
  loading: boolean;
  onOpen: (account: SmmAccount) => void;
}) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label="Loading accounts">
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
      </div>
    );
  }

  if (accounts.length === 0) return <PageEmptyState icon={UsersIcon} title="No accounts assigned to you yet" />;

  return (
    <PlainTable aria-label="My accounts">
      <thead className="table__header">
        <tr>
          {['Account', 'Type', 'Drive', 'Comments'].map(h => <th key={h} className="table__column">{h}</th>)}
        </tr>
      </thead>
      <tbody className="table__body">
        {accounts.map(account => (
          <tr key={account.id} className="table__row">
            <td className="table__cell">
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onPress={() => onOpen(account)}>
                  {accountDisplayName(account)}
                  {account.tier && <span aria-hidden> {TIER_EMOJI[account.tier]}</span>}
                </Button>
                {account.accountLink && (
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={`Open ${account.accountName} on X`}
                    onPress={() => window.open(account.accountLink, '_blank', 'noopener,noreferrer')}
                  >
                    <ExternalLinkIcon className="size-3.5" />
                  </Button>
                )}
              </div>
            </td>
            <td className="table__cell">
              {account.type.length > 0 ? <TypeBadges type={account.type} /> : <span className="text-muted">—</span>}
            </td>
            <td className="table__cell">
              {account.driveLink ? <LinkWithCopy url={account.driveLink} label="Drive" /> : <span className="text-muted">—</span>}
            </td>
            <td className="table__cell max-w-sm text-xs whitespace-pre-wrap break-words text-muted">{account.comments || '—'}</td>
          </tr>
        ))}
      </tbody>
    </PlainTable>
  );
}
