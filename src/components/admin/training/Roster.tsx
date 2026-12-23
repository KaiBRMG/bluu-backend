'use client';

import { Button } from '@heroui/react';
import { CircleStop, RotateCcw, UserMinus } from 'lucide-react';
import { PlainTable } from '@/components/tables/PlainTable';
import type { AdminAttemptCell, AdminModuleDetail, AdminParticipant } from '@/lib/training/types';
import { cn } from '@/lib/utils';
import { AdminStateBadge } from './AdminStateBadge';
import { MirrorMark } from './SubmissionSlots';
import { TimeLeft } from './TimeLeft';

/** What goes under the state badge: the figure the state is about, and the Drive mirror in words. */
function CellNote({ cell, skewMs }: { cell: AdminAttemptCell; skewMs: number }) {
  const uploaded = cell.slotsTotal > 0 ? `${cell.slotsFilled} of ${cell.slotsTotal} uploaded` : null;
  return (
    <span className="flex flex-col items-start gap-0.5 text-xs text-muted tabular-nums">
      {cell.state === 'in-progress' && cell.deadlineMs ? (
        <span>
          {cell.reopenedAtMs ? 'reopened · ' : ''}
          <TimeLeft deadlineMs={cell.deadlineMs} skewMs={skewMs} /> left{uploaded ? ` · ${uploaded}` : ''}
        </span>
      ) : cell.state === 'submitted' || cell.state === 'timed-out' ? (
        <>
          {cell.endedByAdminAtMs && <span>Ended by the team</span>}
          {uploaded && <span>{uploaded}</span>}
        </>
      ) : null}
      <MirrorMark state={cell.mirror} />
    </span>
  );
}

interface RosterProps {
  detail: AdminModuleDetail;
  /** Who to list — the people with access. Removed people live in `RemovedList`. */
  people: AdminParticipant[];
  skewMs: number;
  onView: (person: AdminParticipant) => void;
  onReopen: (person: AdminParticipant, testId: string) => void;
  onEnd: (person: AdminParticipant, testId: string) => void;
  onRemove: (person: AdminParticipant) => void;
}

/**
 * Everyone with access against T1–T7, in one matrix. The open test's column is
 * emphasised. Rows keep the order people were added in, so a live re-read never
 * moves a row under the reader. Removed people are not here — see `RemovedList`
 * — so a module that runs for months does not drag its history through this table.
 */
export default function Roster({ detail, people, skewMs, onView, onReopen, onEnd, onRemove }: RosterProps) {
  const openId = detail.module.openTestId;
  return (
    <PlainTable aria-labelledby="people-heading">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column min-w-48">Candidate</th>
          {detail.tests.map((t) => (
            <th key={t.id} scope="col" className={cn('table__column min-w-32', t.id === openId && 'text-accent-soft-foreground')}>
              {t.id}
              {t.id === openId && <span className="ml-1 font-normal">open</span>}
            </th>
          ))}
          <th scope="col" className="table__column w-24 text-right">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody className="table__body">
        {people.map((person) => {
          const display = person.name ?? person.email;
          return (
            <tr key={person.emailHash} className="table__row">
              <th scope="row" className="table__cell text-left">
                <Button variant="ghost" className="-ml-3 h-auto flex-col items-start gap-0 py-1" onPress={() => onView(person)}>
                  <span className="font-medium">{display}</span>
                  <span className="text-xs font-normal text-muted">
                    {person.name ? `${person.email} · ` : ''}
                    {person.name ? 'Signed in' : 'Not signed in yet'}
                  </span>
                </Button>
              </th>
              {detail.tests.map((t) => {
                const cell = person.tests[t.id];
                return (
                  <td key={t.id} className={cn('table__cell align-top', t.id === openId && 'bg-accent-soft')}>
                    {cell && cell.state !== 'locked' && (
                      <div className="flex flex-col items-start gap-1">
                        <AdminStateBadge state={cell.state} />
                        <CellNote cell={cell} skewMs={skewMs} />
                        {cell.startedAtMs !== null && cell.state !== 'in-progress' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-ml-3 text-muted"
                            aria-label={`Reopen ${t.id} for ${display}`}
                            onPress={() => onReopen(person, t.id)}
                          >
                            <RotateCcw className="size-3.5" />
                            Reopen
                          </Button>
                        )}
                        {cell.state === 'in-progress' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-ml-3 text-danger-soft-foreground"
                            aria-label={`End ${t.id} for ${display} now`}
                            onPress={() => onEnd(person, t.id)}
                          >
                            <CircleStop className="size-3.5" />
                            End
                          </Button>
                        )}
                      </div>
                    )}
                  </td>
                );
              })}
              <td className="table__cell text-right align-top">
                <Button variant="ghost" size="sm" className="text-muted" aria-label={`Remove ${display}`} onPress={() => onRemove(person)}>
                  <UserMinus className="size-3.5" />
                  Remove
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </PlainTable>
  );
}
