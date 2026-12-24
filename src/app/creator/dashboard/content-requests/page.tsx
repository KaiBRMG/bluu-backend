'use client';

import { useMemo } from 'react';
import { CalendarCheck } from 'lucide-react';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PORTAL_H1, PortalPage } from '../../components/PortalPage';
import { WorkSpine } from '../../components/WorkSpine';
import { useCreatorWork } from '../../lib/useCreatorWork';

/**
 * The content plan: everything outstanding, in the order it is due. A finished
 * item leaves this list for the manager's, so the way back is the toast's Undo.
 */
export default function ContentPlanPage() {
  const work = useCreatorWork();
  const { visibleAgenda: agenda, loading, contentError } = work;

  // The day groups the agenda already made, with only the content in them.
  const groups = useMemo(
    () => agenda.groups
      .map(g => ({ ...g, items: g.items.filter(i => i.kind === 'content') }))
      .filter(g => g.items.length > 0),
    [agenda],
  );
  const items = groups.flatMap(g => g.items);
  const late = items.filter(i => i.urgency === 'late').length;

  const intro = loading ? 'Loading your content plan…'
    : contentError ? "We can't show your content plan right now."
    : items.length === 0 ? 'This is the content we need to keep your page running. Nothing is outstanding right now.'
    : `${items.length} outstanding${late > 0 ? `, ${late} of them past due` : ''}. Tap the tick to mark one done.`;

  return (
    <PortalPage title="Content Plan" heading={<h1 className={PORTAL_H1}>Content plan</h1>} intro={intro}>
      <h2 className="sr-only">Schedule</h2>
      <WorkSpine
        work={work} groups={groups} failed={contentError} errorMessage="Couldn't load your content plan."
        endLabel={`${items.length} outstanding in total.`}
        empty={
          <PageEmptyState
            icon={CalendarCheck} title="Content plan is clear"
            description="We follow a strict upload schedule, so new requirements appear here as soon as your manager schedules them."
          />
        }
      />
    </PortalPage>
  );
}
