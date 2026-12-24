'use client';

import { useMemo } from 'react';
import { Inbox } from 'lucide-react';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { formatAmount } from '@/lib/campaignTracking';
import { PORTAL_H1, PortalPage } from '../../components/PortalPage';
import { WorkSpine } from '../../components/WorkSpine';
import { customsByType, sumAmounts, type DayGroup } from '../../lib/agenda';
import { useCreatorWork } from '../../lib/useCreatorWork';
import { TYPE_META } from '../../theme';

/**
 * Every outstanding custom request, on the same axis but grouped by type, with
 * what each group is worth. A finished one goes to the manager and leaves this
 * list; it is outstanding work, not an archive.
 */
export default function CustomRequestsPage() {
  const work = useCreatorWork();
  const { visibleAgenda: agenda, loading, customsError } = work;

  const customs = useMemo(() => agenda.all.filter(i => i.kind === 'custom'), [agenda]);
  const groups = useMemo<DayGroup[]>(
    () => customsByType(customs).map(({ type, items }) => ({
      // The value sits where the day axis puts a date.
      id: type, label: TYPE_META[type].plural, sub: formatAmount(sumAmounts(items)), bucket: 'later', items,
    })),
    [customs],
  );

  const intro = loading ? 'Loading your custom requests…'
    : customsError ? "We can't show your requests right now."
    : customs.length === 0 ? 'Everything your fans have ordered will show up here.'
    : `${customs.length} outstanding, worth ${formatAmount(sumAmounts(customs))} in total.`;

  return (
    <PortalPage title="Custom Requests" heading={<h1 className={PORTAL_H1}>Custom requests</h1>} intro={intro}>
      <h2 className="sr-only">Requests by type</h2>
      <WorkSpine
        work={work} groups={groups} failed={customsError} errorMessage="Couldn't load your custom requests."
        endLabel={`${customs.length} outstanding in total.`}
        empty={
          <PageEmptyState
            icon={Inbox} title="No custom requests right now"
            description="When a fan orders a custom, a call or an item, it appears here with its deadline and value."
          />
        }
      />
    </PortalPage>
  );
}
