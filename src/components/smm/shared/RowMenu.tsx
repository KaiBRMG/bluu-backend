'use client';

import { EllipsisIcon } from 'lucide-react';
import { Button, Dropdown, Label } from '@heroui/react';

export interface RowAction {
  id: string;
  label: string;
  danger?: boolean;
}

/** The "⋯" menu at the end of a row. `label` names what it acts on. */
export function RowMenu({ label, actions, onAction }: {
  label: string;
  actions: RowAction[];
  onAction: (id: string) => void;
}) {
  return (
    <Dropdown>
      <Button isIconOnly size="sm" variant="ghost" aria-label={label}>
        <EllipsisIcon className="size-4" />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu onAction={key => onAction(String(key))}>
          {actions.map(action => (
            <Dropdown.Item key={action.id} id={action.id} textValue={action.label} variant={action.danger ? 'danger' : 'default'}>
              <Label>{action.label}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
