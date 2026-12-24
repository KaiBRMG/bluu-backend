'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Toast } from '@heroui/react';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { useAuth } from '@/components/AuthProvider';
import { useUserData } from '@/hooks/useUserData';
import { usePermissions, getHighestGroupName } from '@/hooks/usePermissions';
import { universalPagesFor } from '@/lib/definitions';
import { isFreelancer } from '@/lib/userAccess';
import { avatarSeed } from '@/lib/utils/avatar';
import { resolveRoute, type RouteAccess } from '@/lib/routes';
import { TimezoneNotice } from '@/components/TimezoneNotice';
import CheckForUpdateDialog from '@/components/CheckForUpdateDialog';
import AppSidebar from './AppSidebar';
import PageHeader from './PageHeader';
import { PageTitleProvider } from './PageTitleContext';
import { ShellIconReader } from './shellIcons';
import { ShellSidebarLink } from './ShellSidebarLink';
import { useShellSidebar } from './useShellSidebar';
import { useRecentPages } from './recentPages';

// Routes that are always accessible (no permission check needed). The universal
// pages carry no page permission either, so the guard below adds them per person.
const ALWAYS_ACCESSIBLE = ['/', '/applications/settings'];

/**
 * The frame, mounted ONCE by `app/(main)/(app)/layout.tsx`. A navigation swaps
 * only `children`; the sidebar, header and their state survive it.
 *
 * Besides drawing, it keeps three jobs the old per-page `AppLayout` had
 * (final-redesign.md behaviour inventory):
 *  - the route guard: an inaccessible page redirects to `/` (REDESIGN.md §4.6,
 *    "No access");
 *  - the `app-data` boot phase;
 *  - the app-wide `TimezoneNotice` (rule 9g).
 * The legacy (shadcn) page providers are wrapped around `children` by the layout,
 * not here — this file must stay free of shadcn.
 */
export default function AppFrame({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { userData: firestoreUserData, loading: userDataLoading, failed, displaced } = useUserData();
  const { teamspaces, accessiblePages, loading: permissionsLoading } = usePermissions();
  const pathname = usePathname();
  const router = useRouter();
  const mainRef = useRef<HTMLElement>(null);

  // The user doc (groups) and page permissions must resolve before the UI is
  // meaningful (otherwise the sidebar is empty and Home shows "Unassigned").
  // `userDataLoading` is false while a signed-in user's first snapshot is still on
  // its way, so ask for the doc itself.
  const awaitingUserDoc = !!user && !firestoreUserData && !failed && !displaced;
  const isDataLoading = userDataLoading || permissionsLoading || awaitingUserDoc;

  // Bridge the data → widgets hand-off: keep the data phase pending for one extra
  // commit after data resolves, so the home widgets mount and register their own
  // boot phases before this one clears — preventing a one-frame flash of the UI
  // before their gates take over.
  const [gatesSettled, setGatesSettled] = useState(() => !isDataLoading);
  useEffect(() => {
    // Deliberately one commit late — that lag IS the bridge described above.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGatesSettled(!isDataLoading);
  }, [isDataLoading]);
  useBootPhase('app-data', isDataLoading || !gatesSettled);

  const freelancer = isFreelancer(firestoreUserData);
  // One access object for the sidebar and Go to, so both list exactly what
  // `canOpenRoute` allows. Its own permissions instance would double the
  // `/api/permissions/pages` fetch.
  const access = useMemo<RouteAccess>(
    () => ({ permittedPageIds: accessiblePages.map(p => p.pageId), freelancer }),
    [accessiblePages, freelancer],
  );
  // Rebuilt only when a field it shows changes — `users/{uid}` is rewritten by
  // presence every ten minutes (rule 9i).
  const name = avatarSeed(firestoreUserData, user);
  const groupName = freelancer ? 'Freelancer' : getHighestGroupName(firestoreUserData?.groups ?? []);
  const photoURL = firestoreUserData?.photoURL || null;
  const userForMenu = useMemo(() => ({ name, groupName, photoURL }), [name, groupName, photoURL]);

  const recentIds = useRecentPages(user?.uid, pathname);
  const shell = useShellSidebar({ uid: user?.uid, access, recentIds, user: userForMenu, ready: !isDataLoading });

  // Route protection: redirect if the user navigates to an inaccessible page.
  // Only after we have data (from cache or API).
  useEffect(() => {
    if (permissionsLoading) return;
    // Empty normally means the load failed, so nobody is bounced on it — but a
    // freelancer with no pages yet is an ordinary state.
    if (!freelancer && accessiblePages.length === 0 && teamspaces.length === 0) return;

    const open = [...ALWAYS_ACCESSIBLE, ...universalPagesFor(freelancer).map(p => p.href)];
    if (open.some(r => pathname === r || pathname === r + '/')) return;
    if (pathname.startsWith('/auth/')) return;

    const hasAccess = accessiblePages.some(p => p.href && pathname.startsWith(p.href));
    if (!hasAccess) router.replace('/');
  }, [pathname, accessiblePages, teamspaces, permissionsLoading, freelancer, router]);

  // The embed bar's tab is named after the page (REDESIGN.md §4.3).
  useEffect(() => {
    const route = resolveRoute(pathname);
    if (route) window.electronAPI?.shellTabs?.report({ pageId: route.id, parentId: route.parentId, title: route.tabName });
  }, [pathname]);

  // The sidebar no longer remounts, and neither does <main>, so a new page would
  // inherit the last one's scroll offset. Start each page at the top.
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [pathname]);

  // The real layout renders underneath the persistent boot loader (provided by
  // BootLoaderProvider above), so its widgets mount and start fetching while the
  // loader stays on top until everything — including those widgets — is ready.
  return (
    <PageTitleProvider>
      {/* `relative` on the root AND on <main> is load-bearing: without a positioned
          ancestor, an absolutely positioned descendant (sr-only text, React Aria's
          visually-hidden inputs) takes the initial containing block, escapes
          <main>'s overflow clip and stretches the DOCUMENT — so the window itself
          scrolls and drags the whole h-screen frame up past the viewport. */}
      <div className="relative flex h-screen w-full overflow-hidden bg-background text-foreground">
        {shell.shown ? <ShellSidebarLink /> : <AppSidebar access={access} recentIds={recentIds} user={userForMenu} />}
        {shell.readsIcons ? <ShellIconReader onRead={shell.setIcons} /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <PageHeader access={access} />
          <main ref={mainRef} className="relative flex-1 overflow-y-auto p-6">
            {/* App-wide because the consequence is app-wide: without a timezone
                every time in the product silently renders in UTC. Disappears the
                moment one is saved. */}
            <TimezoneNotice />
            {children}
          </main>
        </div>
      </div>
      {/* From the shell's account menu; the page's own menu opens its own. */}
      {shell.updateOpen ? <CheckForUpdateDialog open={shell.updateOpen} onOpenChange={shell.setUpdateOpen} /> : null}
      {/* HeroUI toasts — the frame's and every finished page's. A page not yet
          redesigned raises Sonner's; both run until Phase 10 (REDESIGN.md §3.5). */}
      <Toast.Provider />
    </PageTitleProvider>
  );
}
