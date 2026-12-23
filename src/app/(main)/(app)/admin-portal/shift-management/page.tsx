'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Skeleton, Tabs } from '@heroui/react';
import { useActiveUsers } from '@/hooks/useActiveUsers';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import ShiftOverview from '@/components/admin/shift-management/overview/ShiftOverview';
import { PersonSheet, PERSON_SECTIONS, type PersonSection } from '@/components/admin/shift-management/overview/PersonSheet';

/** A toolbar row and a body, sized so switching views does not shift the page. */
function ViewSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-96 max-w-full rounded-xl" />
      <Skeleton className="h-130 w-full rounded-3xl" />
    </div>
  );
}

const loading = ViewSkeleton;
const AdminShifts = dynamic(() => import('@/components/admin/shift-management/AdminShifts'), { loading });
const AdminAnalytics = dynamic(() => import('@/components/admin/shift-management/analytics/AdminAnalytics'), { loading });
const SettingsView = dynamic(() => import('@/components/admin/shift-management/overview/SettingsView'), { loading });

const VIEWS = [
  { id: 'overview', label: 'Overview' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'settings', label: 'Settings' },
] as const;
type View = (typeof VIEWS)[number]['id'];

interface PersonState {
  uid: string;
  section: PersonSection;
  date?: string;
}

/** `?view=schedule&person=uid&section=shifts&date=2026-10-08`, so a link can land on a view or a person. */
function parseUrl(): { view: View; person: PersonState | null } {
  const params = readUrlParams();
  const uid = params.get('person');
  const date = params.get('date');
  return {
    view: VIEWS.find(v => v.id === params.get('view'))?.id ?? 'overview',
    person: uid
      ? {
          uid,
          section: PERSON_SECTIONS.find(s => s.id === params.get('section'))?.id ?? 'timeline',
          date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
        }
      : null,
  };
}

export default function ShiftManagementPage() {
  // One `active_sessions` listener for the whole page (overview + person drawer).
  const { activeSessions, isLoading: liveLoading } = useActiveUsers();
  const [{ view, person }, setState] = useState(parseUrl);

  useEffect(() => {
    const params = new URLSearchParams();
    if (view !== 'overview') params.set('view', view);
    if (person) {
      params.set('person', person.uid);
      params.set('section', person.section);
      if (person.date) params.set('date', person.date);
    }
    writeUrlParams(params);
  }, [view, person]);

  const setView = (next: View) => setState(prev => ({ ...prev, view: next }));
  const setPerson = (next: PersonState | null) => setState(prev => ({ ...prev, person: next }));
  const openPerson = useCallback((uid: string, section: PersonSection = 'timeline', date?: string) => {
    setState(prev => ({ ...prev, person: { uid, section, date } }));
  }, []);

  // Stable, with the views memoised: `activeSessions` changes on every heartbeat
  // anyone sends, and only the overview shows it.
  const openAnalytics = useCallback(() => setState(prev => ({ ...prev, view: 'analytics' })), []);
  const openShifts = useCallback((uid: string) => openPerson(uid, 'shifts'), [openPerson]);
  const openPersonAnalytics = useCallback((uid: string) => openPerson(uid, 'analytics'), [openPerson]);
  const openScreenshots = useCallback((uid: string) => openPerson(uid, 'screenshots'), [openPerson]);

  const views = {
    overview: (
      <ShiftOverview
        activeSessions={activeSessions}
        liveLoading={liveLoading}
        onOpenPerson={openPerson}
        onOpenAnalytics={openAnalytics}
        onOpenPersonAnalytics={openPersonAnalytics}
      />
    ),
    schedule: <AdminShifts onOpenPerson={openShifts} />,
    analytics: <AdminAnalytics onOpenPerson={openPersonAnalytics} />,
    settings: <SettingsView onOpenScreenshots={openScreenshots} />,
  };

  return (
    <>
      <Tabs selectedKey={view} onSelectionChange={key => setView(key as View)}>
        <Tabs.ListContainer className="w-fit">
          <Tabs.List aria-label="Shift Management views">
            {VIEWS.map(v => <Tabs.Tab key={v.id} id={v.id}>{v.label}<Tabs.Indicator /></Tabs.Tab>)}
          </Tabs.List>
        </Tabs.ListContainer>
        {VIEWS.map(v => (
          <Tabs.Panel key={v.id} id={v.id}>{views[v.id]}</Tabs.Panel>
        ))}
      </Tabs>

      <PersonSheet
        uid={person?.uid ?? null}
        activeSessions={activeSessions}
        section={person?.section ?? 'timeline'}
        date={person?.date}
        onSectionChange={section => { if (person) setPerson({ ...person, section }); }}
        onClose={() => setPerson(null)}
      />
    </>
  );
}
