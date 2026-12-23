'use client';

import { Fragment, useState } from 'react';
import { ChevronRight, CornerDownRight, MoreHorizontal } from 'lucide-react';
import { Button, Chip, Link } from '@heroui/react';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { PlainTable } from '@/components/tables/PlainTable';
import type { AdminCreator } from '@/hooks/useAdminCreators';
import { cn } from '@/lib/utils';
import { CreatorMenu, type CreatorAction } from './CreatorMenu';
import { CreatorStatus, TelegramStatus } from './creatorUi';
import { PlatformChip } from './PlatformField';

/** Creators, each with their sub-accounts beneath. A sub-account has no sign-in, so it has no Telegram or status of its own. */
export function CreatorsTable({ creators, onAction }: {
  creators: AdminCreator[];
  onAction: (action: CreatorAction, creator: AdminCreator) => void;
}) {
  // The collapsed ones, so a creator added later starts expanded.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (uid: string) => setCollapsed(prev => {
    const next = new Set(prev);
    if (!next.delete(uid)) next.add(uid);
    return next;
  });

  return (
    <PlainTable aria-label="Creators" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-xl">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column">Creator</th>
          <th scope="col" className="table__column">Platform</th>
          <th scope="col" className="table__column">Telegram</th>
          <th scope="col" className="table__column">Status</th>
          <th scope="col" className="table__column w-16"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody className="table__body">
        {creators.map(creator => {
          const subs = creator.subAccounts;
          const expanded = subs.length > 0 && !collapsed.has(creator.uid);
          return (
            <Fragment key={creator.uid}>
              <tr className="table__row">
                <th scope="row" className="table__cell text-left">
                  <span className="flex items-center gap-2">
                    <span className="size-8 shrink-0">
                      {subs.length > 0 && (
                        <Button
                          isIconOnly size="sm" variant="ghost" aria-expanded={expanded} onPress={() => toggle(creator.uid)}
                          aria-label={`${expanded ? 'Hide' : 'Show'} ${creator.stageName}’s sub-accounts`}
                        >
                          <ChevronRight className={cn('size-4 text-muted transition-transform motion-reduce:transition-none', expanded && 'rotate-90')} aria-hidden />
                        </Button>
                      )}
                    </span>
                    <CreatorAvatar creatorId={creator.uid} name={creator.stageName} photoURL={creator.photoURL} className="size-8 text-xs" />
                    <span className="flex min-w-0 flex-col items-start">
                      <Link onPress={() => onAction('open', creator)} className="font-medium text-foreground">{creator.stageName}</Link>
                      <span className="text-xs font-normal text-muted [overflow-wrap:anywhere]">{creator.OFID}</span>
                    </span>
                    {subs.length > 0 && !expanded && (
                      <span className="whitespace-nowrap text-xs font-normal text-muted">+{subs.length} sub-account{subs.length === 1 ? '' : 's'}</span>
                    )}
                  </span>
                </th>
                <td className="table__cell"><PlatformChip platform={creator.platform} /></td>
                <td className="table__cell"><TelegramStatus creator={creator} /></td>
                <td className="table__cell"><CreatorStatus creator={creator} /></td>
                <td className="table__cell text-right">
                  <CreatorMenu creator={creator} onAction={onAction}>
                    <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${creator.stageName}`}>
                      <MoreHorizontal className="size-4" aria-hidden />
                    </Button>
                  </CreatorMenu>
                </td>
              </tr>
              {expanded && subs.map(sub => (
                <tr key={sub.subAccountId} className="table__row">
                  <th scope="row" className="table__cell text-left font-normal">
                    <span className="flex items-center gap-2 pl-10">
                      <CornerDownRight className="size-3.5 shrink-0 text-muted" aria-hidden />
                      <CreatorAvatar creatorId={sub.subAccountId} name={sub.stageName} photoURL={creator.photoURL} className="size-6 text-[10px]" />
                      <span className="flex min-w-0 flex-col">
                        {sub.stageName}
                        {sub.OFID && <span className="text-xs text-muted [overflow-wrap:anywhere]">{sub.OFID}</span>}
                      </span>
                    </span>
                  </th>
                  <td className="table__cell"><PlatformChip platform={sub.platform} /></td>
                  <td className="table__cell" />
                  <td className="table__cell">{sub.isArchived && <Chip size="sm">Archived</Chip>}</td>
                  <td className="table__cell" />
                </tr>
              ))}
            </Fragment>
          );
        })}
      </tbody>
    </PlainTable>
  );
}
