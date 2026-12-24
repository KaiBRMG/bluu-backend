'use client';

import { cloneElement, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Breadcrumbs, breadcrumbsVariants } from '@heroui/react';
import { ChevronRight } from 'lucide-react';
import { TEAMSPACES } from '@/lib/definitions';
import { getRoute, resolveRoute, type RouteAccess } from '@/lib/routes';
import { usePublishPageHeaderEdge } from '@/hooks/usePageHeaderEdge';
import GoTo from './GoTo';
import HeaderTimer from './HeaderTimer';
import NotificationsButton from './NotificationsButton';
import { usePageTitleState } from './PageTitleContext';

const SEPARATOR = <ChevronRight aria-hidden />;

/**
 * The page header: one 48px row, always visible (REDESIGN.md §4.2). It replaces
 * the 56px top bar AND the title block each page used to draw.
 *
 *   left    a breadcrumb trail ending in the page title as the page's <h1> —
 *           from the route list, so it is there the moment navigation starts and
 *           stays through loading and errors. A portal page reads
 *           "CA Portal > Dashboard"; a record page adds its parent page, then the
 *           record's name once the page has supplied it (`usePageTitle`). Home,
 *           Resources, Tasks and Settings sit in no portal: the title alone.
 *   middle  the page-actions slot (`PageActions`)
 *   right   Go to, timer, notifications — in that order, on every page.
 *           The timer and bell never shrink.
 *
 * It never shows back, reload or a version: those belong to the native embed bar.
 * Its lower edge is where the navigation progress line draws (`usePageHeaderEdge`).
 */
export default function PageHeader({ access }: { access: RouteAccess }) {
  const pathname = usePathname();
  const { record, setActionsTarget } = usePageTitleState();
  const headerRef = useRef<HTMLElement>(null);
  usePublishPageHeaderEdge(headerRef);

  const entry = resolveRoute(pathname);
  const parent = entry?.parentId ? getRoute(entry.parentId) : undefined;
  const title = record ?? entry?.shortName ?? '';
  const portal = TEAMSPACES.find(t => t.id === entry?.teamspaceId)?.name;

  const h1 = (
    <h1 className="min-w-0 truncate text-base font-semibold">
      {title}
    </h1>
  );

  return (
    <header ref={headerRef} className="flex h-12 shrink-0 items-center gap-3 border-b border-separator px-6">
      <div className="flex min-w-0 shrink items-center">
        {portal ? (
          // React Aria treats the last item as the current page, so the parent
          // stays a link. A function child is rendered as-is: no link wrapper,
          // and no separator, so the portal draws its own.
          <Breadcrumbs className="min-w-0" separator={SEPARATOR}>
            {/* A portal has no page of its own, so its name is text, not a link. */}
            <Breadcrumbs.Item className="max-md:hidden">
              {() => (
                <>
                  <span className="text-sm font-medium whitespace-nowrap text-muted">{portal}</span>
                  {cloneElement(SEPARATOR, { className: breadcrumbsVariants().separator() })}
                </>
              )}
            </Breadcrumbs.Item>
            {parent ? (
              <Breadcrumbs.Item href={parent.href} className="whitespace-nowrap">
                {parent.shortName}
              </Breadcrumbs.Item>
            ) : null}
            <Breadcrumbs.Item className="min-w-0 shrink">{() => h1}</Breadcrumbs.Item>
          </Breadcrumbs>
        ) : (
          h1
        )}
      </div>
      <div ref={setActionsTarget} className="flex min-w-0 flex-1 items-center gap-2" />
      <div className="flex shrink-0 items-center gap-2">
        <GoTo access={access} />
        <HeaderTimer />
        <NotificationsButton />
      </div>
    </header>
  );
}
