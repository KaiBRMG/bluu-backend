'use client';

import { useState } from 'react';
import { Table, type SortDescriptor } from '@heroui/react';
import type { AnalyticsUserRow } from '@/hooks/useAnalyticsData';
import { formatDuration, formatPercent } from './analyticsTypes';
import { ChartCard } from './ChartCard';

type SortKey =
  | 'displayName' | 'workingSeconds' | 'daysWorked' | 'activityMean'
  | 'focusRatio' | 'fragmentationRatio' | 'punctuality' | 'noBreakDays';

const COLUMNS: Array<{ key: SortKey; label: string; render: (u: AnalyticsUserRow) => string }> = [
  { key: 'displayName',    label: 'Employee', render: u => u.displayName },
  { key: 'workingSeconds', label: 'Worked',   render: u => formatDuration(u.workingSeconds + u.breakSeconds) },
  { key: 'daysWorked',     label: 'Days',     render: u => String(u.daysWorked) },
  { key: 'activityMean',   label: 'Activity', render: u => u.activityMean !== null ? `${Math.round(u.activityMean)}%` : '—' },
  { key: 'focusRatio',     label: 'Focus',    render: u => formatPercent(u.focusRatio) },
  { key: 'fragmentationRatio', label: 'Interruptions per hour', render: u => u.fragmentationRatio !== null ? u.fragmentationRatio.toFixed(1) : '—' },
  { key: 'punctuality',    label: 'Punctual', render: u => formatPercent(u.punctuality) },
  { key: 'noBreakDays',    label: 'Days without a break', render: u => String(u.noBreakDays) },
];

/**
 * The table IS the accessible view of the charts above — every metric is
 * available as a number here, so nothing is conveyed by colour alone.
 */
export function UserComparisonTable({ byUser, onOpenPerson }: {
  byUser: AnalyticsUserRow[];
  /** Opens the person's drawer from their row. */
  onOpenPerson?: (uid: string) => void;
}) {
  const [sort, setSort] = useState<SortDescriptor>({ column: 'workingSeconds', direction: 'descending' });

  const sortKey = sort.column as SortKey;
  const sorted = [...byUser].sort((a, b) => {
    const av = a[sortKey], bv = b[sortKey];
    // Nulls sort last in either direction — "no data" is not "zero".
    if (av === null || bv === null) return Number(av === null) - Number(bv === null);
    const cmp = typeof av === 'string' || typeof bv === 'string'
      ? String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' })
      : av - bv;
    return sort.direction === 'ascending' ? cmp : -cmp;
  });

  return (
    <ChartCard
      title="By employee"
      description="Every charted metric as a number. Press a column to sort."
      empty={byUser.length === 0}
      emptyMessage="No employees with activity in this range."
      className="col-span-full"
    >
      <Table variant="secondary">
        <Table.ScrollContainer>
          <Table.Content
            aria-label="Metrics by employee"
            sortDescriptor={sort}
            onSortChange={next => setSort(prev => next.column === prev.column
              ? next
              // A new column starts at its most useful end: names A–Z, figures highest first.
              : { column: next.column, direction: next.column === 'displayName' ? 'ascending' : 'descending' })}
            onRowAction={onOpenPerson ? key => onOpenPerson(String(key)) : undefined}
          >
            <Table.Header>
              {COLUMNS.map(c => (
                <Table.Column key={c.key} id={c.key} allowsSorting isRowHeader={c.key === 'displayName'}>
                  {({ sortDirection }) => (
                    <Table.SortableColumnHeader sortDirection={sortDirection}>{c.label}</Table.SortableColumnHeader>
                  )}
                </Table.Column>
              ))}
            </Table.Header>
            <Table.Body>
              {sorted.map(u => (
                <Table.Row key={u.userId} id={u.userId} className={onOpenPerson && 'cursor-pointer'}>
                  {COLUMNS.map(c => (
                    <Table.Cell key={c.key} className="whitespace-nowrap tabular-nums">{c.render(u)}</Table.Cell>
                  ))}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>
    </ChartCard>
  );
}
