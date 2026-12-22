'use client';

import { useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Breadcrumbs } from '@heroui/react';
import { getRoute, resolveRoute, type RouteAccess } from '@/lib/routes';
import { usePublishPageHeaderEdge } from '@/hooks/usePageHeaderEdge';
import GoTo from './GoTo';
import HeaderTimer from './HeaderTimer';
import NotificationsButton from './NotificationsButton';
import { usePageTitleState } from './PageTitleContext';

/**
 * The page header: one 48px row, always visible (REDESIGN.md §4.2). It replaces
 * the 56px top bar AND the title block each page used to draw.
 *
 *   left    the page title as the page's <h1> — from the route list, so it is
 *           there the moment navigation starts and stays through loading and
 *           errors. A record page shows its parent as a Breadcrumb, then the
 *           record's name once the page has supplied it (`usePageTitle`).
 *   middle  the page-actions slot (`PageActions`)
 *   right   Go to, timer, notifications — in that order, on every page.
 *           The timer and bell never shrink.
 *
 * It never shows back, reload or a version: those belong to the native embed bar.
 * Its lower edge is where the navigation progress line draws (`usePageHeaderEdge`).
 */
export default function PageHeader({ access }: { access: RouteAccess }) {
  const pathname = usePathname();
  const { record, headingRef, setActionsTarget } = usePageTitleState();
  const headerRef = useRef<HTMLElement>(null);
  usePublishPageHeaderEdge(headerRef);

  const entry = resolveRoute(pathname);
  const parent = entry?.parentId ? getRoute(entry.parentId) : undefined;
  const title = record ?? entry?.shortName ?? '';

  const h1 = (
    <h1 ref={headingRef} tabIndex={-1} className="min-w-0 truncate text-base font-semibold outline-none">
      {title}
    </h1>
  );

  return (
    <header ref={headerRef} className="flex h-12 shrink-0 items-center gap-3 border-b border-separator px-6">
      <div className="flex min-w-0 shrink items-center">
        {parent ? (
          // The record is the trail's last item, so React Aria treats IT as the
          // current page and the parent stays a link (with HeroUI's separator).
          // A function child is rendered as-is, not wrapped in a link.
          <Breadcrumbs className="min-w-0">
            <Breadcrumbs.Item href={parent.href}>{parent.shortName}</Breadcrumbs.Item>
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
