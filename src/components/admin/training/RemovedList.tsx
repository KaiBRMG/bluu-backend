'use client';

import { Button } from '@heroui/react';
import { UserPlus } from 'lucide-react';
import { PlainTable } from '@/components/tables/PlainTable';
import type { AdminParticipant } from '@/lib/training/types';
import { formatWhen } from './zonedTime';

interface RemovedListProps {
  people: AdminParticipant[];
  timezone: string;
  onView: (person: AdminParticipant) => void;
  onRestore: (person: AdminParticipant) => void;
}

/**
 * Everyone whose access was removed — kept apart from the live roster so a module that runs
 * continuously stays readable. Their work is still here: click a name for the same sheet the
 * roster opens. Most recently removed first.
 */
export default function RemovedList({ people, timezone, onView, onRestore }: RemovedListProps) {
  if (people.length === 0) {
    return <p className="text-sm text-muted">No one has been removed.</p>;
  }
  const sorted = [...people].sort((a, b) => (b.revokedAtMs ?? 0) - (a.revokedAtMs ?? 0));
  return (
    <PlainTable aria-label="Removed candidates">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column min-w-48">Candidate</th>
          <th scope="col" className="table__column min-w-40">Removed</th>
          <th scope="col" className="table__column min-w-32">Work</th>
          <th scope="col" className="table__column w-24 text-right">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody className="table__body">
        {sorted.map((person) => {
          const display = person.name ?? person.email;
          const tests = Object.values(person.tests);
          const started = tests.filter((c) => c.startedAtMs !== null).length;
          return (
            <tr key={person.emailHash} className="table__row">
              <th scope="row" className="table__cell text-left">
                <Button variant="ghost" className="-ml-3 h-auto flex-col items-start gap-0 py-1" onPress={() => onView(person)}>
                  <span className="font-medium">{display}</span>
                  {person.name && <span className="text-xs font-normal text-muted">{person.email}</span>}
                </Button>
              </th>
              <td className="table__cell text-muted tabular-nums">
                {person.revokedAtMs ? formatWhen(person.revokedAtMs, timezone) : '—'}
              </td>
              <td className="table__cell text-muted tabular-nums">
                {started > 0 ? `${started} of ${tests.length} tests started` : 'No tests started'}
              </td>
              <td className="table__cell text-right">
                <Button variant="ghost" size="sm" aria-label={`Restore ${display}`} onPress={() => onRestore(person)}>
                  <UserPlus className="size-3.5" />
                  Restore
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </PlainTable>
  );
}
