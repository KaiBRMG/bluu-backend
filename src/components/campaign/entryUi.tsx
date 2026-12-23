'use client';

import type { ReactNode } from 'react';
import { Chip, Dropdown, Label } from '@heroui/react';
import type { CampaignEntry, CRStatus } from '@/lib/campaignTracking';
import { STATUS_CHIP, isEntryArchived, titleOf } from './entryModel';

export function StatusChip({ status }: { status: CRStatus }) {
  // "Rejected" reads as final; to the agent it means the manager wants more.
  return <Chip size="sm" variant="soft" color={STATUS_CHIP[status]}>{status === 'Rejected' ? 'Needs info' : status}</Chip>;
}

export type EntryAction = 'open' | 'transfer' | 'archive' | 'unarchive';

const ACTION_LABEL: Record<EntryAction, string> = { open: 'Open', transfer: 'Transfer', archive: 'Archive', unarchive: 'Unarchive' };

export function EntryMenu({ entry, inDrawer = false, onAction, children }: {
  entry: CampaignEntry;
  inDrawer?: boolean;
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  const actions: EntryAction[] = [...(inDrawer ? [] : ['open' as const]), 'transfer', isEntryArchived(entry) ? 'unarchive' : 'archive'];
  return (
    <Dropdown>
      {children}
      <Dropdown.Popover placement={inDrawer ? 'top start' : 'bottom end'}>
        <Dropdown.Menu aria-label={`Actions for ${titleOf(entry)}`} onAction={key => onAction(key as EntryAction, entry)}>
          {actions.map(action => (
            <Dropdown.Item key={action} id={action} textValue={ACTION_LABEL[action]}><Label>{ACTION_LABEL[action]}</Label></Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
