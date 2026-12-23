'use client';

import type { ReactNode } from 'react';
import { Chip, Dropdown, Label } from '@heroui/react';
import type { CampaignEntry, CRStatus } from '@/lib/campaignTracking';
import { STATUS_CHIP, isEntryArchived, titleOf } from './entryModel';

export function StatusChip({ status }: { status: CRStatus }) {
  // "Rejected" reads as final; to the agent it means the manager wants more.
  return <Chip size="sm" variant="soft" color={STATUS_CHIP[status]}>{status === 'Rejected' ? 'Needs info' : status}</Chip>;
}

export type EntryAction = 'open' | 'transfer' | 'archive' | 'unarchive' | 'complete' | 'reopen' | 'delete';

const ACTION_LABEL: Record<EntryAction, string> = {
  open: 'Open', transfer: 'Transfer', archive: 'Archive', unarchive: 'Unarchive',
  complete: 'Mark as complete', reopen: 'Mark as incomplete', delete: 'Delete',
};

/** `manager`: whoever holds the Creator Portal's Custom Requests page, on a custom request. */
export function EntryMenu({ entry, inDrawer = false, manager = false, onAction, children }: {
  entry: CampaignEntry;
  inDrawer?: boolean;
  manager?: boolean;
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  const actions: EntryAction[] = [
    ...(inDrawer ? [] : ['open' as const]),
    ...(manager ? [entry.status === 'Completed' ? 'reopen' as const : 'complete' as const] : []),
    'transfer',
    isEntryArchived(entry) ? 'unarchive' : 'archive',
    ...(manager ? ['delete' as const] : []),
  ];
  return (
    <Dropdown>
      {children}
      <Dropdown.Popover placement={inDrawer ? 'top start' : 'bottom end'}>
        <Dropdown.Menu aria-label={`Actions for ${titleOf(entry)}`} onAction={key => onAction(key as EntryAction, entry)}>
          {actions.map(action => (
            <Dropdown.Item key={action} id={action} textValue={ACTION_LABEL[action]} variant={action === 'delete' ? 'danger' : undefined}>
              <Label>{ACTION_LABEL[action]}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
