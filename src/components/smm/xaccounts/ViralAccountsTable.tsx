'use client';

import { useMemo, useState } from 'react';
import { FlameIcon } from 'lucide-react';
import { Skeleton } from '@heroui/react';
import { PersonLabel } from '@/components/people/PersonLabel';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { GroupHeaderRow } from '@/components/smm/shared/GroupHeaderRow';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { NetworkBadge, TypeBadges, accountDisplayName } from '@/components/smm/shared/badges';
import { SMM_NETWORKS } from '@/types/firestore';
import type { SmmAccount, SmmNetwork } from '@/types/firestore';

const COLS = 4;

/**
 * Read-only listing of every account SMMs may copy viral posts from
 * (`isViralBonus`), grouped by network. Small enough to load in one request,
 * so — unlike the admin database — nothing here is lazy.
 *
 * The last column is the page's **suggester** (`suggestedBy`), not its assignee:
 * on this page the interesting relationship is who nominated the page and
 * therefore earns the $2 share each time someone copies from it.
 */
export function ViralAccountsTable({
  accounts,
  loading,
}: {
  accounts: SmmAccount[];
  loading: boolean;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (network: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(network)) next.delete(network); else next.add(network);
    return next;
  });

  const byNetwork = useMemo(() => {
    const map = new Map<SmmNetwork, SmmAccount[]>();
    for (const account of accounts) {
      if (!map.has(account.network)) map.set(account.network, []);
      map.get(account.network)!.push(account);
    }
    return map;
  }, [accounts]);

  if (loading) {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label="Loading viral accounts">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
      </div>
    );
  }

  if (accounts.length === 0) return <PageEmptyState icon={FlameIcon} title="No viral accounts yet" />;

  return (
    <PlainTable aria-label="Viral accounts">
      <thead className="table__header">
        <tr>
          {['Account', 'Link', 'Type', 'Suggested by'].map(h => <th key={h} className="table__column">{h}</th>)}
        </tr>
      </thead>
      <tbody className="table__body">
        {SMM_NETWORKS.flatMap(network => {
          const group = byNetwork.get(network) ?? [];
          if (group.length === 0) return [];
          const open = !collapsed.has(network);
          return [
            <GroupHeaderRow key={`n-${network}`} open={open} onToggle={() => toggle(network)} colSpan={COLS}>
              <NetworkBadge network={network} />
              <span className="text-xs text-muted tabular-nums">
                {group.length} account{group.length === 1 ? '' : 's'}
              </span>
            </GroupHeaderRow>,
            ...(open ? group.map(account => (
              <tr key={account.id} className="table__row">
                <td className="table__cell font-medium">{accountDisplayName(account)}</td>
                <td className="table__cell">
                  {account.accountLink
                    ? <LinkWithCopy url={account.accountLink} className="max-w-56" />
                    : <span className="text-muted">—</span>}
                </td>
                <td className="table__cell">
                  {account.type.length > 0 ? <TypeBadges type={account.type} /> : <span className="text-muted">—</span>}
                </td>
                <td className="table__cell">
                  {account.suggestedBy
                    ? <PersonLabel name={account.suggestedByName ?? ''} photoURL={account.suggestedByPhotoURL ?? null} />
                    : <span className="text-muted">—</span>}
                </td>
              </tr>
            )) : []),
          ];
        })}
      </tbody>
    </PlainTable>
  );
}
