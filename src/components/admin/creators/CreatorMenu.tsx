'use client';

import type { ReactNode } from 'react';
import { Dropdown, Label } from '@heroui/react';
import type { AdminCreator } from '@/hooks/useAdminCreators';

export type CreatorAction = 'open' | 'link' | 'disconnect' | 'deactivate' | 'reactivate' | 'archive' | 'restore' | 'delete';

const LABEL: Record<CreatorAction, string> = {
  open: 'Open',
  link: 'Copy Telegram link',
  disconnect: 'Disconnect Telegram',
  deactivate: 'Deactivate',
  reactivate: 'Reactivate',
  archive: 'Archive',
  restore: 'Restore',
  delete: 'Delete',
};

/** An AI creator has no sign-in, so nothing about Telegram or portal access applies to it. */
function actionsFor(creator: AdminCreator, inDrawer: boolean): CreatorAction[] {
  const signsIn = !creator.isAiCreator;
  return [
    // The drawer has its own link button, which shows the link as well as copying it.
    ...(inDrawer ? [] : ['open' as const, ...(signsIn ? ['link' as const] : [])]),
    ...(signsIn && creator.telegram ? ['disconnect' as const] : []),
    ...(signsIn ? [creator.isActive ? 'deactivate' as const : 'reactivate' as const] : []),
    creator.isArchived ? 'restore' : 'archive',
    'delete',
  ];
}

export function CreatorMenu({ creator, inDrawer = false, onAction, children }: {
  creator: AdminCreator;
  inDrawer?: boolean;
  onAction: (action: CreatorAction, creator: AdminCreator) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  return (
    <Dropdown>
      {children}
      <Dropdown.Popover placement={inDrawer ? 'top start' : 'bottom end'}>
        <Dropdown.Menu aria-label={`Actions for ${creator.stageName}`} onAction={key => onAction(key as CreatorAction, creator)}>
          {actionsFor(creator, inDrawer).map(action => (
            <Dropdown.Item key={action} id={action} textValue={LABEL[action]} variant={action === 'delete' ? 'danger' : 'default'}>
              <Label>{action === 'link' && creator.telegram ? 'Copy new Telegram link' : LABEL[action]}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
