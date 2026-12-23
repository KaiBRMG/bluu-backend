'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Ellipsis, ListChecks } from 'lucide-react';
import { Button, Card, Link, toast } from '@heroui/react';
import { codeOf, paidOf, sumUnpaid, titleOf, unpaidOf } from '@/components/campaign/entryModel';
import { EntryMenu, StatusChip, type EntryAction } from '@/components/campaign/entryUi';
import { FacetMenu } from '@/components/filters/FacetMenu';
import { Segmented } from '@/components/filters/Segmented';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import type { EntryWrites } from '@/hooks/useCampaignEntries';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { formatAmount, sortByPriority, type CampaignEntry } from '@/lib/campaignTracking';
import { formatDueDay, formatStamp } from '@/lib/utils/dayFormat';
import { creatorFacets, inCreators } from './requestModel';

type Tab = 'open' | 'unpaid' | 'finished' | 'archived';
type Owner = 'creatorID' | 'createdBy';

const PAGE_SIZE = 20;
const TABS: { value: Tab; label: string }[] = [
  { value: 'open', label: 'Under way' }, { value: 'unpaid', label: 'Unpaid' },
  { value: 'finished', label: 'Finished' }, { value: 'archived', label: 'Archived' },
];
const EMPTY: Record<Tab, { title: string; description: string }> = {
  open: { title: 'Nothing under way', description: 'Approved requests, and the ones you sent back, show here until they are finished.' },
  unpaid: { title: 'Everything is paid', description: 'Requests with money still owed show here.' },
  finished: { title: 'Nothing newly finished', description: 'Finished requests stay here until someone dismisses them.' },
  archived: { title: 'Nothing newly archived', description: 'Archived requests stay here until someone dismisses them.' },
};

/** The requests nobody has dismissed yet, past the decision: what is moving, owed, finished or given up. */
export function WorkTable({ entries, writes, nameOf, people, personOf, isLate, onAction }: {
  entries: CampaignEntry[];
  writes: Pick<EntryWrites, 'dismiss'>;
  nameOf: (creatorId: string) => string;
  people: Record<string, string>;
  personOf: (uid: string) => ReactNode;
  isLate: (entry: CampaignEntry) => boolean;
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
}) {
  const { timezone } = useViewerTimezone();
  const [tab, setTab] = useState<Tab>('open');
  const [owner, setOwner] = useState<Owner>('creatorID');
  const [creators, setCreators] = useState<string[]>([]);
  const [chosenPage, setPage] = useState(1);
  const [dismissing, setDismissing] = useState<ReadonlySet<string>>(new Set());

  const byTab = useMemo<Record<Tab, CampaignEntry[]>>(() => {
    const newest = (rows: CampaignEntry[]) => rows.sort((a, b) => b.lastEditedTime.localeCompare(a.lastEditedTime));
    return {
      open: sortByPriority(entries.filter(e => e.status === 'In Progress' || e.status === 'Rejected'))
        .sort((a, b) => Number(isLate(b)) - Number(isLate(a))),
      unpaid: entries.filter(e => e.status !== 'Archived' && unpaidOf(e) > 0),
      finished: newest(entries.filter(e => e.status === 'Completed')),
      archived: newest(entries.filter(e => e.status === 'Archived')),
    };
  }, [entries, isLate]);

  const facets = useMemo(() => creatorFacets(byTab[tab], nameOf), [byTab, tab, nameOf]);
  const selected = creators.filter(id => facets.some(f => f.value === id));
  const dismissable = tab === 'finished' || tab === 'archived';
  const filtered = inCreators(byTab[tab], selected);

  // Whoever is owed the most first, and each owner's rows together.
  const owed = new Map(tab === 'unpaid' ? [...Map.groupBy(filtered, e => e[owner])].map(([id, own]) => [id, sumUnpaid(own)]) : []);
  const rows = tab === 'unpaid'
    ? [...filtered].sort((a, b) => (owed.get(b[owner]) ?? 0) - (owed.get(a[owner]) ?? 0) || a[owner].localeCompare(b[owner]) || unpaidOf(b) - unpaidOf(a))
    : filtered;
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(chosenPage, totalPages);
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const ownerName = (id: string) => (owner === 'creatorID' ? nameOf(id) : personOf(id));

  const dismiss = async (targets: CampaignEntry[]) => {
    setDismissing(new Set(targets.map(e => e.id)));
    const results = await Promise.allSettled(targets.map(e => writes.dismiss(e.id)));
    const failed = results.filter(r => r.status === 'rejected').length;
    if (failed > 0) toast.danger(targets.length === 1 ? `Could not dismiss ${titleOf(targets[0])}` : `${failed} of ${targets.length} could not be dismissed`, { description: 'They are still listed. Try again.' });
    else toast.success(targets.length === 1 ? 'Dismissed' : `${targets.length} dismissed`, { description: targets.length === 1 ? titleOf(targets[0]) : undefined });
    setDismissing(new Set());
  };

  return (
    <section aria-labelledby="work" className="flex flex-col gap-3">
      <h2 id="work" className="text-base font-medium">Follow up</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          aria-label="Show" value={tab} onChange={next => { setTab(next); setPage(1); }}
          options={TABS.map(({ value, label }) => ({ value, label: <>{label} <span className="tabular-nums text-muted">{byTab[value].length}</span></> }))}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {tab === 'unpaid' && (
            <Segmented
              aria-label="Group by" size="sm" value={owner} onChange={next => { setOwner(next); setPage(1); }}
              options={[{ value: 'creatorID', label: 'By creator' }, { value: 'createdBy', label: 'By chat agent' }]}
            />
          )}
          {(facets.length > 1 || selected.length > 0) && (
            <FacetMenu label="Creator" facets={facets} selected={selected} onChange={next => { setCreators(next); setPage(1); }} />
          )}
          {dismissable && rows.length > 1 && (
            <Button variant="secondary" isPending={dismissing.size > 1} isDisabled={dismissing.size > 0} onPress={() => void dismiss(rows)}>Dismiss all {rows.length}</Button>
          )}
        </div>
      </div>

      {rows.length === 0 ? <Card><PageEmptyState icon={ListChecks} {...EMPTY[tab]} /></Card> : (
        <>
          <PlainTable aria-labelledby="work" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-2xl">
            <thead className="table__header">
              <tr>
                <th scope="col" className="table__column">Request</th>
                <th scope="col" className="table__column">Creator</th>
                <th scope="col" className="table__column">Status</th>
                <th scope="col" className="table__column">{dismissable ? 'Changed' : 'Due'}</th>
                <th scope="col" className="table__column">Paid</th>
                <th scope="col" className="table__column">Created by</th>
                <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="table__body">
              {shown.map((entry, i) => {
                const late = isLate(entry);
                const startsGroup = tab === 'unpaid' && entry[owner] !== shown[i - 1]?.[owner];
                return (
                  <Fragment key={entry.id}>
                    {startsGroup && (
                      <tr className="table__row">
                        <th scope="rowgroup" colSpan={7} className="table__cell text-left font-medium">
                          <span className="flex gap-3">
                            {ownerName(entry[owner])}
                            <span className="font-normal tabular-nums text-muted">{formatAmount(owed.get(entry[owner]) ?? 0)} unpaid</span>
                          </span>
                        </th>
                      </tr>
                    )}
                    <tr className="table__row">
                      <th scope="row" className="table__cell text-left font-normal">
                        <span className="flex flex-col items-start">
                          <Link onPress={() => onAction('open', entry)} className="font-medium text-foreground [overflow-wrap:anywhere]">{entry.fanName}</Link>
                          <span className="whitespace-nowrap text-xs tabular-nums text-muted">{codeOf(entry)}{entry.priority && ` · ${entry.priority} priority`}</span>
                        </span>
                      </th>
                      <td className="table__cell">{nameOf(entry.creatorID)}</td>
                      <td className="table__cell"><StatusChip status={entry.status} /></td>
                      <td className={`table__cell tabular-nums ${late && !dismissable ? 'text-danger-soft-foreground' : 'text-muted'}`}>
                        {dismissable ? formatStamp(entry.lastEditedTime, timezone) : <>{entry.dueDate ? formatDueDay(entry.dueDate) : '—'}{late && ' · Overdue'}</>}
                      </td>
                      <td className={`table__cell whitespace-nowrap tabular-nums ${unpaidOf(entry) > 0 ? 'text-danger-soft-foreground' : ''}`}>{paidOf(entry)}</td>
                      <td className="table__cell">{people[entry.createdBy] ?? personOf(entry.createdBy)}</td>
                      <td className="table__cell">
                        <span className="flex items-center justify-end gap-1">
                          {dismissable && (
                            <Button
                              size="sm" variant="secondary" aria-label={`Dismiss ${titleOf(entry)}`} isPending={dismissing.has(entry.id)}
                              isDisabled={dismissing.size > 0} onPress={() => void dismiss([entry])}
                            >
                              Dismiss
                            </Button>
                          )}
                          <EntryMenu entry={entry} manager onAction={onAction}>
                            <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${titleOf(entry)}`}><Ellipsis className="size-4" aria-hidden /></Button>
                          </EntryMenu>
                        </span>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </PlainTable>
          <Pages page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}
    </section>
  );
}
