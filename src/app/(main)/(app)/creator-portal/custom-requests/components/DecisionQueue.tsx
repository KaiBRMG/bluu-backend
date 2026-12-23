'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Button, Card, Chip, toast } from '@heroui/react';
import { DecisionBar } from '@/components/campaign/DecisionBar';
import { PRIORITY_OPTIONS, codeOf, paidOf, titleOf, toPriority } from '@/components/campaign/entryModel';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { FacetMenu } from '@/components/filters/FacetMenu';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import type { EntryWrites } from '@/hooks/useCampaignEntries';
import type { CampaignEntry } from '@/lib/campaignTracking';
import { formatDueDay } from '@/lib/utils/dayFormat';
import { ageInDays, creatorFacets, inCreators } from './requestModel';

interface RowProps {
  writes: Pick<EntryWrites, 'approve' | 'reject'>;
  now: number;
  nameOf: (creatorId: string) => string;
  personOf: (uid: string) => ReactNode;
  isLate: (entry: CampaignEntry) => boolean;
  onOpen: (entry: CampaignEntry) => void;
}

/** What waits for a decision, oldest first, with everything needed to make it. */
export function DecisionQueue({ entries, ...row }: RowProps & { entries: CampaignEntry[] }) {
  const [creators, setCreators] = useState<string[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const facets = useMemo(() => creatorFacets(entries, row.nameOf), [entries, row.nameOf]);
  // A creator with nothing left to decide drops out of the filter by itself.
  const selected = creators.filter(id => facets.some(f => f.value === id));

  return (
    <section aria-labelledby="to-decide" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="to-decide" ref={headingRef} tabIndex={-1} className="text-base font-medium outline-none">To decide</h2>
        {entries.length > 0 && <Chip size="sm" variant="soft" color="warning" className="tabular-nums">{entries.length}</Chip>}
        <div className="ml-auto flex items-center gap-3">
          {entries.length > 1 && <span className="text-xs text-muted">Oldest first</span>}
          {facets.length > 1 && <FacetMenu label="Creator" facets={facets} selected={selected} onChange={setCreators} />}
        </div>
      </div>
      {entries.length === 0
        ? <Card><PageEmptyState icon={Check} title="Nothing to decide" description="New requests wait here until you approve them or send them back." /></Card>
        : (
          <ul className="flex flex-col gap-3">
            {inCreators(entries, selected).map(entry => (
              <li key={entry.id}><DecisionRow entry={entry} {...row} onDecided={() => headingRef.current?.focus()} /></li>
            ))}
          </ul>
        )}
    </section>
  );
}

function DecisionRow({ entry, writes, now, nameOf, personOf, isLate, onOpen, onDecided }: RowProps & { entry: CampaignEntry; onDecided: () => void }) {
  const [priority, setPriority] = useState(entry.priority ?? '');
  const days = ageInDays(entry, now);

  const decide = async (write: Promise<void>, done: string) => {
    try {
      await write;
      toast.success(done, { description: titleOf(entry) });
      // The row is about to go, and keyboard focus with it.
      onDecided();
      return true;
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'Could not save the decision');
      return false;
    }
  };

  const facts: [string, ReactNode, boolean?][] = [
    ['Paid', paidOf(entry)],
    ['Due', <>{formatDueDay(entry.dueDate)}{isLate(entry) && ' · Overdue'}</>, isLate(entry)],
    ...(entry.callType ? [['Call', entry.callType] as [string, ReactNode]] : []),
    ...(entry.length ? [['Length', entry.length] as [string, ReactNode]] : []),
    ['By', personOf(entry.createdBy)],
  ];

  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <CreatorAvatar creatorId={entry.creatorID} name={nameOf(entry.creatorID)} className="size-6 text-[10px]" />
        <h3 className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{nameOf(entry.creatorID)} for {entry.fanName}</h3>
        <span className="text-xs tabular-nums text-muted">{codeOf(entry)}</span>
        <span className={`ml-auto text-xs tabular-nums ${days >= 7 ? 'text-warning-soft-foreground' : 'text-muted'}`}>
          {days < 1 ? 'Added today' : `Added ${days} ${days === 1 ? 'day' : 'days'} ago`}
        </span>
      </div>
      <p className="max-w-prose whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{entry.description || 'No description.'}</p>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {facts.map(([label, value, late]) => (
          <div key={label} className="flex gap-1.5">
            <dt className="text-muted">{label}</dt>
            <dd className={`tabular-nums ${late ? 'text-danger-soft-foreground' : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {entry.managerComment && (
        <p className="max-w-prose whitespace-pre-wrap text-sm text-muted">Sent back before: {entry.managerComment}</p>
      )}
      <DecisionBar
        entry={entry}
        leading={(
          <>
            <OptionSelect
              aria-label={`Priority of ${titleOf(entry)}`} options={PRIORITY_OPTIONS} value={priority || 'none'} className="w-36"
              onChange={value => setPriority(toPriority(value))}
            />
            <Button size="sm" variant="ghost" aria-label={`Open ${titleOf(entry)}`} onPress={() => onOpen(entry)}>Open</Button>
          </>
        )}
        onApprove={() => decide(writes.approve(entry.id, { priority: priority || null }), 'Approved')}
        onReject={reason => decide(writes.reject(entry.id, reason), 'Sent back')}
      />
    </Card>
  );
}
