'use client';

import type { ReactNode } from 'react';
import { Button as RowButton } from 'react-aria-components';
import { Card } from '@heroui/react';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { formatAmount, type CampaignEntry, type Creator } from '@/lib/campaignTracking';
import { paidOf, sumUnpaid, unpaidOf } from './entryModel';

/** One card per creator, whoever has the most unpaid first. */
export function EntriesByCreator({ entries, creators, detailOf, onOpen }: {
  entries: CampaignEntry[];
  creators: Creator[];
  /** The second line of a row. */
  detailOf: (entry: CampaignEntry) => ReactNode;
  onOpen: (entry: CampaignEntry) => void;
}) {
  const byCreator = Map.groupBy(entries, e => e.creatorID);
  const groups = creators
    .flatMap(creator => {
      const own = byCreator.get(creator.creatorID);
      return own ? [{ creator, own, unpaid: sumUnpaid(own) }] : [];
    })
    .sort((a, b) => b.unpaid - a.unpaid);

  return (
    <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map(({ creator, own, unpaid }) => (
        <Card key={creator.creatorID}>
          <div className="flex items-center gap-2">
            <CreatorAvatar creatorId={creator.creatorID} name={creator.stageName} photoURL={creator.photoURL} className="size-6 text-[10px]" />
            <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{creator.stageName}</h3>
            {unpaid > 0 && <span className="text-sm tabular-nums">{formatAmount(unpaid)} unpaid</span>}
          </div>
          <ul className="-mx-2 flex flex-col">
            {own.map(entry => (
              <li key={entry.id}>
                <RowButton
                  onPress={() => onOpen(entry)}
                  className="flex w-full flex-col gap-0.5 rounded-xl px-2 py-2 text-left outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus data-[hovered]:bg-default"
                >
                  <span className="flex w-full items-baseline gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">{entry.fanName}</span>
                    <span className={`shrink-0 text-xs tabular-nums ${unpaidOf(entry) > 0 ? 'text-danger-soft-foreground' : 'text-muted'}`}>{paidOf(entry)}</span>
                  </span>
                  <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">{detailOf(entry)}</span>
                </RowButton>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
