'use client';

import Link from 'next/link';
import { Card, Chip, Skeleton } from '@heroui/react';
import { GraduationCap } from 'lucide-react';
import RefreshButton from '@/components/admin/training/RefreshButton';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useTrainingModules } from '@/hooks/useTrainingAdmin';
import { getTest } from '@/lib/training/modules';

/**
 * Training: the modules a candidate can be sat on. A module is a switch — on lets
 * approved candidates in, off is a hard stop — and holds tests that open one at a
 * time. The switch itself, the tests and the roster live on the module's page, so
 * turning a module off is always done with the running attempts in view. The
 * candidate side lives at /training (documentation/training.md).
 */
export default function AdminTrainingPage() {
  const { modules, error, refreshing, refetch, refresh } = useTrainingModules();

  return (
    <div className="max-w-6xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <p className="text-sm text-muted">Switch a module on, open its tests one at a time, and watch how each person is getting on.</p>
        <RefreshButton onClick={refresh} refreshing={refreshing} className="shrink-0" />
      </div>

      {error ? (
        <LoadError message={error} onRetry={refetch} />
      ) : !modules ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-hidden>
          <Skeleton className="h-28 rounded-3xl" />
        </div>
      ) : modules.length === 0 ? (
        <PageEmptyState
          icon={GraduationCap}
          title="No training modules yet"
          description="Modules are defined in code, so there is nothing to switch on here until one ships."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {modules.map((m) => (
            <li key={m.id}>
              <Link
                href={`/admin-portal/training/${m.id}`}
                prefetch={false}
                className="group block rounded-3xl focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Card className="group-hover:bg-surface-secondary">
                  <Card.Header className="flex-row items-start justify-between gap-3">
                    <Card.Title>{m.title}</Card.Title>
                    <Chip size="sm" variant="soft" color={m.isOn ? 'accent' : 'default'}>
                      {m.isOn ? 'On' : 'Off'}
                    </Chip>
                  </Card.Header>
                  <Card.Content className="text-sm text-muted tabular-nums">
                    {m.participantCount} {m.participantCount === 1 ? 'person' : 'people'}
                    {m.allTestsOpen
                      ? ' · all tests are open'
                      : m.openTestId
                        ? ` · ${m.openTestId} ${getTest(m.id, m.openTestId)?.title ?? ''} is open`
                        : m.isOn
                          ? ' · no test open'
                          : ''}
                  </Card.Content>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
