'use client';

import type { ReactNode } from 'react';
import { Chip, Dropdown, Label } from '@heroui/react';
import type { ContentRequest } from '@/hooks/useContentPlan';

/** A due date is a calendar day, so it reads the same in every timezone. */
export function formatDueDay(dueDate: string | null): string {
  if (!dueDate) return 'No due date';
  const day = new Date(`${dueDate.split('T')[0]}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return dueDate;
  return day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatStamp(iso: string | null, timeZone: string): string {
  return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone }) : '—';
}

export const titleOf = (request: ContentRequest) => request.contentSummary || 'Content request';

export function StatusChip({ status }: { status: ContentRequest['status'] }) {
  return <Chip size="sm" variant="soft" color={status === 'Completed' ? 'success' : 'warning'}>{status}</Chip>;
}

export type RequestAction = 'open' | 'complete' | 'delete';

const ACTION_LABEL: Record<RequestAction, string> = { open: 'Open', complete: 'Mark as complete', delete: 'Delete' };

export function RequestMenu({ request, inDrawer = false, onAction, children }: {
  request: ContentRequest;
  inDrawer?: boolean;
  onAction: (action: RequestAction, request: ContentRequest) => void;
  /** The button that opens it. */
  children: ReactNode;
}) {
  const actions: RequestAction[] = [
    ...(inDrawer ? [] : ['open' as const]),
    ...(request.status === 'Outstanding' ? ['complete' as const] : []),
    'delete',
  ];
  return (
    <Dropdown>
      {children}
      <Dropdown.Popover placement={inDrawer ? 'top start' : 'bottom end'}>
        <Dropdown.Menu aria-label={`Actions for ${titleOf(request)}`} onAction={key => onAction(key as RequestAction, request)}>
          {actions.map(action => (
            <Dropdown.Item key={action} id={action} textValue={ACTION_LABEL[action]} variant={action === 'delete' ? 'danger' : 'default'}>
              <Label>{ACTION_LABEL[action]}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
