'use client';

import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { Breadcrumbs } from '@heroui/react';
import { ROUTES, resolveRoute } from '@/lib/routes';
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
 */
export default function PageHeader() {
  const pathname = usePathname();
  const { record, headingRef, setActionsTarget } = usePageTitleState();

  const entry = resolveRoute(pathname);
  const parent = entry?.parentId ? ROUTES.find(r => r.id === entry.parentId) : undefined;
  const title = record ?? entry?.shortName ?? '';

  const h1 = (
    <h1 ref={headingRef} tabIndex={-1} className="min-w-0 truncate text-base font-semibold outline-none">
      {title}
    </h1>
  );

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-separator px-6">
      <div className="flex min-w-0 shrink items-center gap-2">
        {parent ? (
          <>
            <Breadcrumbs className="shrink-0">
              {parent.href ? (
                <Breadcrumbs.Item href={parent.href}>{parent.shortName}</Breadcrumbs.Item>
              ) : (
                <Breadcrumbs.Item>{parent.shortName}</Breadcrumbs.Item>
              )}
            </Breadcrumbs>
            <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />
          </>
        ) : null}
        {h1}
      </div>
      <div ref={setActionsTarget} className="flex min-w-0 flex-1 items-center gap-2" />
      <div className="flex shrink-0 items-center gap-2">
        <GoTo />
        <HeaderTimer />
        <NotificationsButton />
      </div>
    </header>
  );
}
