'use client';

import { useMemo, useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Button as RowButton } from 'react-aria-components';
import { Button, Card, Chip, Link, Skeleton } from '@heroui/react';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import type { ContentRequest, LiveRequests } from '@/hooks/useContentPlan';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import type { Creator } from '@/lib/campaignTracking';
import { formatDueDay, formatStamp, titleOf } from './contentUi';

const REVIEW_ROWS = 5;

/** Work creators have finished that nobody here has dismissed yet. Nothing to review shows nothing. */
export function ToReview({ live, requests, nameOf, onOpen, onDismiss, onDismissAll }: {
  live: LiveRequests;
  /** Active creators' only. */
  requests: ContentRequest[];
  nameOf: (creatorId: string) => string;
  onOpen: (request: ContentRequest) => void;
  onDismiss: (request: ContentRequest) => Promise<void>;
  onDismissAll: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  if (live.failed) return <LoadError message="Finished content could not be read." onRetry={live.retry} />;
  if (requests.length === 0) return null;

  return (
    <section aria-labelledby="to-review" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="to-review" className="text-base font-medium">Finished, to review</h2>
        <Chip size="sm" variant="soft" color="success" className="tabular-nums">{requests.length}</Chip>
        <Button size="sm" variant="secondary" className="ml-auto" onPress={onDismissAll}>Dismiss all</Button>
      </div>
      <PlainTable aria-labelledby="to-review" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-xl">
        <thead className="table__header">
          <tr>
            <th scope="col" className="table__column">Request</th>
            <th scope="col" className="table__column">Creator</th>
            <th scope="col" className="table__column">Type</th>
            <th scope="col" className="table__column">Completed</th>
            <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="table__body">
          {(showAll ? requests : requests.slice(0, REVIEW_ROWS)).map(request => (
            <ReviewRow
              key={request.id} request={request} creatorName={nameOf(request.creatorID)}
              onOpen={() => onOpen(request)} onDismiss={() => onDismiss(request)}
            />
          ))}
        </tbody>
      </PlainTable>
      {requests.length > REVIEW_ROWS && (
        <Button size="sm" variant="ghost" className="self-start" aria-expanded={showAll} onPress={() => setShowAll(v => !v)}>
          {showAll ? 'Show fewer' : `Show all ${requests.length}`}
        </Button>
      )}
    </section>
  );
}

function ReviewRow({ request, creatorName, onOpen, onDismiss }: {
  request: ContentRequest;
  creatorName: string;
  onOpen: () => void;
  onDismiss: () => Promise<void>;
}) {
  const { timezone } = useViewerTimezone();
  const [pending, setPending] = useState(false);
  return (
    <tr className="table__row">
      <th scope="row" className="table__cell text-left font-normal">
        <Link onPress={onOpen} className="font-medium text-foreground">{titleOf(request)}</Link>
      </th>
      <td className="table__cell">
        <span className="flex items-center gap-2">
          <CreatorAvatar creatorId={request.creatorID} className="size-6 text-[10px]" /> {creatorName}
        </span>
      </td>
      <td className="table__cell"><Chip size="sm">{request.contentType}</Chip></td>
      <td className="table__cell whitespace-nowrap tabular-nums text-muted">{formatStamp(request.completedAt, timezone)}</td>
      <td className="table__cell text-right">
        <Button
          size="sm" variant="secondary" isPending={pending} aria-label={`Dismiss ${titleOf(request)}`}
          onPress={() => { setPending(true); void onDismiss().finally(() => setPending(false)); }}
        >
          Dismiss
        </Button>
      </td>
    </tr>
  );
}

/** Everything still to come, by creator. Creators with something overdue come first. */
export function Outstanding({ live, requests, creators, isLate, onOpen }: {
  live: LiveRequests;
  requests: ContentRequest[] | null;
  creators: Creator[];
  isLate: (request: ContentRequest) => boolean;
  onOpen: (request: ContentRequest) => void;
}) {
  const groups = useMemo(() => {
    const byCreator = Map.groupBy(requests ?? [], r => r.creatorID);
    return creators
      .flatMap(creator => {
        const own = byCreator.get(creator.creatorID);
        return own ? [{ creator, own, late: own.filter(isLate).length }] : [];
      })
      .sort((a, b) => Number(b.late > 0) - Number(a.late > 0));
  }, [requests, creators, isLate]);
  const late = groups.reduce((sum, g) => sum + g.late, 0);

  let body;
  if (live.failed) body = <LoadError message="Outstanding requests could not be read." onRetry={live.retry} />;
  else if (requests === null) body = <Skeleton className="h-64 w-full rounded-3xl" aria-label="Loading outstanding requests" />;
  else if (groups.length === 0) body = <Card><PageEmptyState icon={CalendarCheck} title="Nothing outstanding" description="No creator has content still to make." /></Card>;
  else {
    body = (
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map(({ creator, own, late: ownLate }) => (
          <Card key={creator.creatorID}>
            <div className="flex items-center gap-2">
              <CreatorAvatar creatorId={creator.creatorID} name={creator.stageName} photoURL={creator.photoURL} className="size-6 text-[10px]" />
              <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{creator.stageName}</h3>
              {ownLate > 0 && <Chip size="sm" variant="soft" color="danger" className="tabular-nums">{ownLate} overdue</Chip>}
              <span className="text-xs tabular-nums text-muted">{own.length}</span>
            </div>
            <ul className="-mx-2 flex flex-col">
              {own.map(request => (
                <li key={request.id}>
                  <RowButton
                    onPress={() => onOpen(request)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus data-[hovered]:bg-default"
                  >
                    <span className="min-w-0 flex-1 truncate">{titleOf(request)}</span>
                    <span className={`shrink-0 text-xs tabular-nums ${isLate(request) ? 'text-danger-soft-foreground' : 'text-muted'}`}>
                      {isLate(request) && 'Overdue · '}{formatDueDay(request.dueDate)}
                    </span>
                  </RowButton>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <section aria-labelledby="outstanding" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="outstanding" className="text-base font-medium">Outstanding</h2>
        {late > 0 && <Chip size="sm" variant="soft" color="danger" className="tabular-nums">{late} overdue</Chip>}
      </div>
      {body}
    </section>
  );
}
