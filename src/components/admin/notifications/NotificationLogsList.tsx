'use client';

import { useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Button, ListBox, SearchField, Select, Skeleton, Table, type SortDescriptor } from '@heroui/react';
import { RotateCw, X } from 'lucide-react';
import { LoadError } from '@/components/states/LoadError';
import { DeletedUser } from '@/components/DeletedUser';
import {
  useNotificationLogs,
  type LogRangeDays,
  type NotificationLogRow,
} from '@/hooks/useNotificationLogs';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { NOTIFICATION_TYPE_BADGE } from '@/lib/notificationTypeBadge';
import { TypeChip } from './TypeChip';

// ─── Derived vocabularies ───────────────────────────────────────────
//
// A notification carries two raw booleans (`read`, `dismissedByUser`) and its
// provenance as a nullable `batchId`. Both collapse into one closed vocabulary
// here rather than being rendered as columns of ticks, so a row states *where
// this landed* in one glance (DESIGN.md — derive a stage, don't show enums).

type DeliveryStage = 'unopened' | 'opened' | 'dismissed';

const DELIVERY_STAGE: Record<DeliveryStage, { label: string; dot: string; ink: string }> = {
  // Orange waits on a person — nobody has looked at this one yet.
  unopened: { label: 'Unopened', dot: 'bg-warning', ink: 'text-warning' },
  opened: { label: 'Opened', dot: 'bg-success', ink: 'text-success' },
  dismissed: { label: 'Dismissed', dot: 'bg-muted', ink: 'text-muted' },
};

function deliveryStage(row: NotificationLogRow): DeliveryStage {
  if (row.dismissedByUser) return 'dismissed';
  return row.read ? 'opened' : 'unopened';
}

type SourceKind = 'manual' | 'automated';

/** Provenance is `batchId`, never `sentByName` — an unsent batch leaves the name null. */
const sourceKind = (row: NotificationLogRow): SourceKind => (row.batchId ? 'manual' : 'automated');

const RANGE_LABELS: Record<LogRangeDays, string> = {
  1: 'Last 24 hours',
  7: 'Last 7 days',
  30: 'Last 30 days',
  90: 'Last 90 days',
  0: 'All time',
};

const RANGE_VALUES: LogRangeDays[] = [1, 7, 30, 90, 0];

type SortKey = 'sent' | 'recipient' | 'title' | 'type' | 'status';

interface Filters {
  query: string;
  type: string;
  source: string;
  status: string;
  recipient: string;
}

const NO_FILTERS: Filters = {
  query: '',
  type: 'all',
  source: 'all',
  status: 'all',
  recipient: 'all',
};

function SortColumn({ id, label, className, isRowHeader }: {
  id: SortKey;
  label: string;
  className?: string;
  isRowHeader?: boolean;
}) {
  return (
    <Table.Column allowsSorting id={id} className={className} isRowHeader={isRowHeader}>
      {({ sortDirection }) => (
        <Table.SortableColumnHeader sortDirection={sortDirection}>{label}</Table.SortableColumnHeader>
      )}
    </Table.Column>
  );
}

function FilterSelect({ label, value, onChange, options, className }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { id: string; label: string; count?: number }[];
  className: string;
}) {
  return (
    <Select
      aria-label={label}
      className={className}
      value={value}
      onChange={v => { if (typeof v === 'string') onChange(v); }}
    >
      <Select.Trigger>
        <Select.Value className="truncate" />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className="min-w-52">
        <ListBox className="max-h-72 overflow-y-auto">
          {options.map(option => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
              <span>
                {option.label}
                {option.count !== undefined && (
                  <span className="ml-1.5 text-muted tabular-nums">{option.count}</span>
                )}
              </span>
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

export default function NotificationLogsList() {
  const [days, setDays] = useState<LogRangeDays>(7);
  const { rows, loading, loadingMore, error, nextCursor, loadMore, refetch } =
    useNotificationLogs(days);
  const { timezone } = useViewerTimezone();

  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<SortDescriptor>({ column: 'sent', direction: 'descending' });

  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters(prev => ({ ...prev, [key]: value }));

  const filtersActive =
    filters.query.trim() !== '' ||
    filters.type !== 'all' ||
    filters.source !== 'all' ||
    filters.status !== 'all' ||
    filters.recipient !== 'all';

  // One predicate per facet, so a facet's own count can be taken with that
  // facet cleared. A count taken over the whole window is a lie (DESIGN.md).
  const predicates = useMemo(() => {
    const needle = filters.query.trim().toLowerCase();
    return {
      query: (r: NotificationLogRow) =>
        needle === '' ||
        r.title.toLowerCase().includes(needle) ||
        r.message.toLowerCase().includes(needle) ||
        r.displayName.toLowerCase().includes(needle) ||
        (r.sentByName ?? '').toLowerCase().includes(needle),
      type: (r: NotificationLogRow) => filters.type === 'all' || r.type === filters.type,
      source: (r: NotificationLogRow) =>
        filters.source === 'all' || sourceKind(r) === filters.source,
      status: (r: NotificationLogRow) =>
        filters.status === 'all' || deliveryStage(r) === filters.status,
      recipient: (r: NotificationLogRow) =>
        filters.recipient === 'all' || r.userId === filters.recipient,
    };
  }, [filters]);

  /** Rows matching every facet except the named one — the basis of a faceted count. */
  const rowsExcept = useMemo(() => {
    const keys = Object.keys(predicates) as (keyof typeof predicates)[];
    const out = {} as Record<keyof typeof predicates, NotificationLogRow[]>;
    for (const skip of keys) {
      out[skip] = rows.filter(r => keys.every(k => k === skip || predicates[k](r)));
    }
    return out;
  }, [rows, predicates]);

  const filtered = useMemo(
    () => rowsExcept.query.filter(predicates.query),
    [rowsExcept, predicates],
  );

  const sorted = useMemo(() => {
    const dir = sort.direction === 'ascending' ? 1 : -1;
    const stageOrder: DeliveryStage[] = ['unopened', 'opened', 'dismissed'];
    // A deleted user sorts last in either direction's natural reading by
    // standing in as the highest codepoint, rather than jumping to the top.
    const name = (r: NotificationLogRow) => r.displayName || '￿';

    return [...filtered].sort((a, b) => {
      switch (sort.column) {
        case 'recipient':
          return dir * name(a).localeCompare(name(b));
        case 'title':
          return dir * a.title.localeCompare(b.title);
        case 'type':
          return dir * a.type.localeCompare(b.type);
        case 'status':
          return dir * (stageOrder.indexOf(deliveryStage(a)) - stageOrder.indexOf(deliveryStage(b)));
        case 'sent':
        default:
          return dir * ((a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
      }
    });
  }, [filtered, sort]);

  // Recipient options come from the window itself — a picker listing the whole
  // registry would offer names with nothing behind them.
  const recipientOptions = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const r of rowsExcept.recipient) {
      const entry = counts.get(r.userId);
      if (entry) entry.count += 1;
      else counts.set(r.userId, { name: r.displayName, count: 1 });
    }
    return [...counts.entries()]
      .map(([uid, v]) => ({ uid, ...v }))
      .sort((a, b) => (a.name || '￿').localeCompare(b.name || '￿'));
  }, [rowsExcept]);

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rowsExcept.type) counts.set(r.type, (counts.get(r.type) ?? 0) + 1);
    return counts;
  }, [rowsExcept]);

  const sourceCounts = useMemo(() => {
    const counts = { manual: 0, automated: 0 };
    for (const r of rowsExcept.source) counts[sourceKind(r)] += 1;
    return counts;
  }, [rowsExcept]);

  const statusCounts = useMemo(() => {
    const counts: Record<DeliveryStage, number> = { unopened: 0, opened: 0, dismissed: 0 };
    for (const r of rowsExcept.status) counts[deliveryStage(r)] += 1;
    return counts;
  }, [rowsExcept]);

  /** A newly chosen column starts ascending, except Sent, which starts newest first. */
  function changeSort(next: SortDescriptor) {
    setSort(
      next.column !== sort.column && next.column === 'sent' ? { ...next, direction: 'descending' } : next,
    );
  }

  const exactTime = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: timezone,
        }).format(new Date(iso))
      : 'Unknown';

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <SearchField
        aria-label="Search the notification log"
        value={filters.query}
        onChange={v => set('query', v)}
        className="min-w-44 flex-1"
      >
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="Search title, message or person…" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>

      <FilterSelect
        label="Filter by type"
        className="w-34"
        value={filters.type}
        onChange={v => set('type', v)}
        options={[
          { id: 'all', label: 'All types' },
          ...Object.entries(NOTIFICATION_TYPE_BADGE).map(([id, meta]) => ({
            id, label: meta.label, count: typeCounts.get(id) ?? 0,
          })),
        ]}
      />
      <FilterSelect
        label="Filter by source"
        className="w-36"
        value={filters.source}
        onChange={v => set('source', v)}
        options={[
          { id: 'all', label: 'All sources' },
          { id: 'automated', label: 'Automated', count: sourceCounts.automated },
          { id: 'manual', label: 'Sent by admin', count: sourceCounts.manual },
        ]}
      />
      <FilterSelect
        label="Filter by status"
        className="w-34"
        value={filters.status}
        onChange={v => set('status', v)}
        options={[
          { id: 'all', label: 'Any status' },
          ...(Object.keys(DELIVERY_STAGE) as DeliveryStage[]).map(id => ({
            id, label: DELIVERY_STAGE[id].label, count: statusCounts[id],
          })),
        ]}
      />
      <FilterSelect
        label="Filter by recipient"
        className="w-40"
        value={filters.recipient}
        onChange={v => set('recipient', v)}
        options={[
          { id: 'all', label: 'All recipients' },
          ...recipientOptions.map(o => ({ id: o.uid, label: o.name || 'Deleted User', count: o.count })),
        ]}
      />
      <FilterSelect
        label="Time range"
        className="w-34"
        value={String(days)}
        onChange={v => setDays(Number(v) as LogRangeDays)}
        options={RANGE_VALUES.map(v => ({ id: String(v), label: RANGE_LABELS[v] }))}
      />

      {filtersActive && (
        <Button variant="ghost" size="sm" onPress={() => setFilters(NO_FILTERS)}>
          <X className="size-4" />
          Clear filters
        </Button>
      )}

      <Button
        isIconOnly
        variant="ghost"
        size="sm"
        onPress={refetch}
        isPending={loading}
        aria-label="Refresh the log"
      >
        <RotateCw className="size-4" />
      </Button>
    </div>
  );

  let body;
  if (loading) {
    body = (
      <div className="flex flex-col gap-2">
        {[...Array(8)].map((_, i) => (
          <Skeleton key={i} className="h-11 w-full rounded-lg" />
        ))}
      </div>
    );
  } else if (error) {
    body = <LoadError message={error} onRetry={refetch} />;
  } else if (rows.length === 0) {
    body = (
      <p className="text-sm text-muted">
        Nothing was sent in this window. Widen the range to look further back.
      </p>
    );
  } else if (sorted.length === 0) {
    body = (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted">Nothing matches these filters.</p>
        <Button size="sm" variant="secondary" onPress={() => setFilters(NO_FILTERS)}>
          Clear them to see all {rows.length}
        </Button>
      </div>
    );
  } else {
    body = (
      <>
        <Table>
          <Table.ScrollContainer>
            <Table.Content
              aria-label="Notification delivery log"
              className="table-fixed"
              sortDescriptor={sort}
              onSortChange={changeSort}
            >
              <Table.Header>
                <SortColumn id="title" label="Notification" isRowHeader />
                <SortColumn id="type" label="Type" className="w-28" />
                <SortColumn id="recipient" label="Recipient" className="w-44" />
                <Table.Column id="source" className="w-40">Source</Table.Column>
                <SortColumn id="status" label="Status" className="w-32" />
                <SortColumn id="sent" label="Sent" className="w-36" />
              </Table.Header>
              <Table.Body>
                {sorted.map(row => {
                  const stage = DELIVERY_STAGE[deliveryStage(row)];
                  return (
                    <Table.Row key={row.id} id={row.id}>
                      <Table.Cell>
                        <span className="block truncate font-medium" title={row.title}>{row.title}</span>
                        <span className="block truncate text-xs text-muted" title={row.message}>
                          {row.message}
                        </span>
                      </Table.Cell>
                      <Table.Cell><TypeChip type={row.type} /></Table.Cell>
                      <Table.Cell className="truncate text-muted">
                        {row.displayName || <DeletedUser />}
                      </Table.Cell>
                      <Table.Cell className="truncate text-muted">
                        {row.batchId ? (row.sentByName ?? 'Sent by an admin') : 'Automated'}
                      </Table.Cell>
                      <Table.Cell>
                        <span className={`inline-flex items-center gap-1.5 ${stage.ink}`}>
                          <span aria-hidden className={`size-1.5 rounded-full ${stage.dot}`} />
                          {stage.label}
                        </span>
                      </Table.Cell>
                      <Table.Cell className="text-muted tabular-nums">
                        <span title={exactTime(row.createdAt)}>
                          {row.createdAt
                            ? formatDistanceToNow(new Date(row.createdAt), { addSuffix: true })
                            : '—'}
                        </span>
                      </Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>

        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-muted">
            Showing <span className="tabular-nums">{sorted.length}</span> of{' '}
            <span className="tabular-nums">{rows.length}</span> loaded ·{' '}
            {RANGE_LABELS[days].toLowerCase()} · creators are notified over Telegram and have no
            in-app record here
          </p>
          {nextCursor && (
            <Button variant="secondary" size="sm" onPress={loadMore} isPending={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load more'}
            </Button>
          )}
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {controls}
      {body}
    </div>
  );
}
