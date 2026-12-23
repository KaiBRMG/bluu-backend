'use client';

import { useState } from 'react';
import { Ellipsis, ListChecks, UserRound } from 'lucide-react';
import { Button, Card, Chip, Link, Skeleton, Switch } from '@heroui/react';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import { useCreatorContentPlan, type ContentRequest } from '@/hooks/useContentPlan';
import type { Creator } from '@/lib/campaignTracking';
import { RequestMenu, StatusChip, formatDueDay, titleOf, type RequestAction } from './contentUi';

const PAGE_SIZE = 20;

/** One creator's whole list. Nothing is read until a creator is chosen. */
export function CreatorRequests({ creators, creatorId, onCreatorChange, withCompleted, onWithCompletedChange, isLate, onAction }: {
  creators: Creator[];
  creatorId: string | null;
  onCreatorChange: (creatorId: string) => void;
  withCompleted: boolean;
  onWithCompletedChange: (on: boolean) => void;
  isLate: (request: ContentRequest) => boolean;
  onAction: (action: RequestAction, request: ContentRequest) => void;
}) {
  const { requests, failed, retry } = useCreatorContentPlan(creatorId, withCompleted);
  const [chosenPage, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil((requests?.length ?? 0) / PAGE_SIZE));
  const page = Math.min(chosenPage, totalPages);

  let body;
  if (!creatorId) {
    body = <Card><PageEmptyState icon={UserRound} title="Choose a creator" description="Their full list shows here, finished requests included if you want them." /></Card>;
  } else if (failed) {
    body = <LoadError message="This creator’s requests could not be read." onRetry={retry} />;
  } else if (requests === null) {
    body = <Skeleton className="h-64 w-full rounded-3xl" aria-label="Loading requests" />;
  } else if (requests.length === 0) {
    body = (
      <Card>
        <PageEmptyState
          icon={ListChecks} title={withCompleted ? 'No content requests yet' : 'Nothing outstanding'}
          action={withCompleted ? undefined : <Button variant="secondary" onPress={() => onWithCompletedChange(true)}>Show completed</Button>}
        />
      </Card>
    );
  } else {
    body = (
      <>
        <PlainTable aria-labelledby="by-creator" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-xl">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Request</th>
              <th scope="col" className="table__column">Type</th>
              <th scope="col" className="table__column">Due</th>
              <th scope="col" className="table__column">Status</th>
              <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="table__body">
            {requests.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(request => (
              <tr key={request.id} className="table__row">
                <th scope="row" className="table__cell text-left font-normal">
                  <Link onPress={() => onAction('open', request)} className="font-medium text-foreground">{titleOf(request)}</Link>
                </th>
                <td className="table__cell"><Chip size="sm">{request.contentType}</Chip></td>
                <td className={`table__cell whitespace-nowrap tabular-nums ${isLate(request) ? 'text-danger-soft-foreground' : 'text-muted'}`}>
                  {formatDueDay(request.dueDate)}{isLate(request) && ' · Overdue'}
                </td>
                <td className="table__cell"><StatusChip status={request.status} /></td>
                <td className="table__cell text-right">
                  <RequestMenu request={request} onAction={onAction}>
                    <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${titleOf(request)}`}>
                      <Ellipsis className="size-4" aria-hidden />
                    </Button>
                  </RequestMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </PlainTable>
        <Pages page={page} totalPages={totalPages} onPageChange={setPage} />
      </>
    );
  }

  return (
    <section aria-labelledby="by-creator" className="flex flex-col gap-3">
      <h2 id="by-creator" className="text-base font-medium">All requests by creator</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <OptionSelect
          aria-label="Creator" placeholder="Choose a creator" variant="primary" className="w-64" value={creatorId ?? ''}
          options={creators.map(c => ({ value: c.creatorID, label: c.stageName }))}
          onChange={next => { setPage(1); onCreatorChange(next); }}
        />
        <Switch isSelected={withCompleted} onChange={on => { setPage(1); onWithCompletedChange(on); }}>
          <Switch.Content>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            Show completed
          </Switch.Content>
        </Switch>
      </div>
      {body}
    </section>
  );
}
