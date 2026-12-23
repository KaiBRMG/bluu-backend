'use client';

import dynamic from 'next/dynamic';
import { Drawer, Skeleton, Tabs } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useBasicUsers } from '@/hooks/useBasicUsers';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { NO_DRAG } from '@/lib/drawerDrag';
import { formatClock, type LiveSession } from '@/lib/shiftOverview';
import { LiveStateLabel } from './personUi';

function SectionSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-64 rounded-xl" />
      <Skeleton className="h-72 w-full rounded-3xl" />
    </div>
  );
}

// Each section is loaded on first open — most visits read one.
const loading = SectionSkeleton;
const AdminTimesheets = dynamic(() => import('../AdminTimesheets'), { loading });
const AdminScreenshots = dynamic(() => import('../AdminScreenshots'), { loading });
const AdminAnalytics = dynamic(() => import('../analytics/AdminAnalytics'), { loading });
const PersonShifts = dynamic(() => import('./PersonShifts').then(m => m.PersonShifts), { loading });
const PersonLeave = dynamic(() => import('./PersonLeave').then(m => m.PersonLeave), { loading });
const PersonTrackingSettings = dynamic(
  () => import('../OrganizationSettings').then(m => m.PersonTrackingSettings),
  { loading },
);

export type PersonSection = 'timeline' | 'screenshots' | 'shifts' | 'analytics' | 'leave' | 'settings';

export const PERSON_SECTIONS: Array<{ id: PersonSection; label: string }> = [
  { id: 'timeline', label: 'Timesheet' },
  { id: 'screenshots', label: 'Screenshots' },
  { id: 'shifts', label: 'Shifts' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'leave', label: 'Leave' },
  { id: 'settings', label: 'Tracking settings' },
];

interface PersonSheetProps {
  uid: string | null;
  /** The page's single `active_sessions` listener. */
  activeSessions: LiveSession[];
  section: PersonSection;
  date?: string;
  onSectionChange: (section: PersonSection) => void;
  onClose: () => void;
}

/**
 * Everything about one person, opened from any name on the page. The person is
 * chosen once, here, and every section is scoped to them.
 *
 * A drawer rather than a page so the dashboard stays behind it: opening someone
 * from the queue is a peek, and closing returns to the same place in the list.
 */
export function PersonSheet({ uid, activeSessions, section, date, onSectionChange, onClose }: PersonSheetProps) {
  // Names only matter once someone is open; the closed drawer fetches nothing.
  const { users, groups } = useBasicUsers(!!uid);
  const { timezone } = useViewerTimezone();

  const person = users.find(u => u.uid === uid);
  const name = person?.displayName || 'Employee';
  const groupNames = groups.filter(g => person?.groups.includes(g.id)).map(g => g.name).filter(Boolean);

  const live = activeSessions.find(s => s.userId === uid);
  // The working state's lastUpdated is a heartbeat, not a transition — only
  // the other states have an exact "since".
  const since = live
    ? live.currentState === 'working'
      ? `clocked in ${formatClock(live.startTime.getTime(), timezone)}`
      : `since ${formatClock(live.lastUpdated.getTime(), timezone)}`
    : undefined;

  const sections = uid && {
    timeline: <AdminTimesheets key={`${uid}:${date}`} selectedUserId={uid} initialDate={date} />,
    screenshots: <AdminScreenshots key={`${uid}:${date}`} selectedUserId={uid} initialDate={date} />,
    shifts: <PersonShifts key={`${uid}:${date}`} uid={uid} date={date} />,
    analytics: <AdminAnalytics key={uid} lockedUserId={uid} />,
    leave: <PersonLeave key={uid} uid={uid} />,
    settings: <PersonTrackingSettings key={uid} uid={uid} />,
  };

  return (
    <Drawer>
      <Drawer.Backdrop isOpen={!!uid} onOpenChange={open => { if (!open) onClose(); }}>
        <Drawer.Content placement="right">
          {/* Drag-to-dismiss would fight selecting screenshots and scrolling charts. */}
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-[min(60rem,calc(100vw-4rem))]">
            <Drawer.CloseTrigger />
            <Drawer.Header className="flex-row items-center gap-3 pr-12">
              <UserAvatar name={name} photoURL={person?.photoURL} className="size-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <Drawer.Heading className="truncate">{name}</Drawer.Heading>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <LiveStateLabel session={live} since={since} />
                  {groupNames.length > 0 && <span className="truncate">· {groupNames.join(', ')}</span>}
                </p>
              </div>
            </Drawer.Header>
            <Drawer.Body className="text-foreground">
              <Tabs selectedKey={section} onSelectionChange={key => onSectionChange(key as PersonSection)}>
                <Tabs.ListContainer className="w-fit max-w-full">
                  <Tabs.List aria-label={`${name}'s records`}>
                    {PERSON_SECTIONS.map(s => (
                      <Tabs.Tab key={s.id} id={s.id} className="whitespace-nowrap">{s.label}<Tabs.Indicator /></Tabs.Tab>
                    ))}
                  </Tabs.List>
                </Tabs.ListContainer>
                {PERSON_SECTIONS.map(s => (
                  <Tabs.Panel key={s.id} id={s.id} className="px-0 pt-5 pb-0">
                    {sections && sections[s.id]}
                  </Tabs.Panel>
                ))}
              </Tabs>
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}
