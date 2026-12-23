'use client';

import { Button as RowButton } from 'react-aria-components';
import { Card, Chip } from '@heroui/react';
import type { CampaignEntry } from '@/lib/campaignTracking';

/** The viewer's own requests a manager sent back, with what they asked for. */
export function NeedsInfo({ entries, nameOf, onOpen }: {
  entries: CampaignEntry[];
  nameOf: (creatorId: string) => string;
  onOpen: (entry: CampaignEntry) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="needs-info" className="flex flex-col gap-3">
      <div>
        <div className="flex items-center gap-2">
          <h2 id="needs-info" className="text-base font-medium">Needs info</h2>
          <Chip size="sm" variant="soft" color="danger" className="tabular-nums">{entries.length}</Chip>
        </div>
        <p className="mt-1 text-sm text-muted">A manager sent these back. Open one, answer what they ask, and it goes for approval again.</p>
      </div>
      <Card>
        <ul className="-mx-2 -my-1 flex flex-col">
          {entries.map(entry => (
            <li key={entry.id}>
              <RowButton
                onPress={() => onOpen(entry)}
                className="flex w-full flex-col gap-1 rounded-xl px-2 py-2 text-left outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus data-[hovered]:bg-default"
              >
                <span className="text-sm">
                  {entry.fanName}
                  <span className="text-muted"> · <span className="tabular-nums">{entry.CR}</span> · {nameOf(entry.creatorID)}</span>
                </span>
                {entry.managerComment && <span className="line-clamp-3 max-w-prose whitespace-pre-wrap text-sm text-muted">{entry.managerComment}</span>}
              </RowButton>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
