'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, PanelLeftClose } from 'lucide-react';
import { Button, Disclosure, Separator, Tooltip } from '@heroui/react';
// A sidebar row is a navigation item, not a text link: HeroUI's `Link` underlines
// on hover. React Aria's Link is what it wraps, and — unlike a plain `next/link`
// anchor — it takes part in the Tooltip's focus wiring. Navigation goes through
// the app's RouterProvider (HeroProviders), which arms NavigationWatchdog and
// never prefetches, so rule 9i holds by construction.
import { Link as NavLink } from 'react-aria-components';
import type { ResolvedAccess } from '@/types/firestore';
import { TEAMSPACES } from '@/lib/definitions';
import { SIDEBAR_ROUTES, canOpenRoute, resolveRoute, type RouteEntry } from '@/lib/routes';
import { PageIcon } from '@/components/PageIcon';
import { UserMenu } from './UserMenu';
import { useOpenRoute } from './useOpenRoute';

const OPEN_KEY = 'sidebar_teamspace_open';
const COLLAPSED_KEY = 'sidebar_collapsed';

/** Cmd/Ctrl+B must not hijack bold inside a text field or rich-text editor. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

/**
 * One destination. The same markup renders a link and a button (a satellite or a
 * version-gated page) so they cannot drift apart. When the rail is collapsed the
 * FULL name goes in a tooltip — "Admin", "Dashboard" and "Custom Requests" each
 * exist in two portals with the same icon, so the icon alone cannot tell them
 * apart. Tooltip delay comes from `--tooltip-delay` (500ms).
 */
function NavItem({
  entry,
  active,
  collapsed,
  onOpen,
}: {
  entry: RouteEntry;
  active: boolean;
  collapsed: boolean;
  onOpen: (entry: RouteEntry) => void;
}) {
  const className = [
    'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none transition-colors',
    'focus-visible:ring-2 focus-visible:ring-focus',
    active ? 'bg-default font-medium text-default-foreground' : 'text-foreground hover:bg-fill-hover',
    collapsed ? 'justify-center px-0' : '',
  ].join(' ');

  const inner = (
    <>
      <PageIcon name={entry.icon ?? undefined} className="size-4 shrink-0" />
      {collapsed ? <span className="sr-only">{entry.fullName}</span> : <span className="min-w-0 flex-1 truncate text-left">{entry.shortName}</span>}
      {entry.opensWindow && !collapsed ? (
        // Marked until the embed bar and shell build A are both live, after which GoLogin opens as a tab.
        <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-label="Opens in its own window" />
      ) : null}
    </>
  );

  const control =
    entry.href && !entry.opensWindow && !entry.minShellVersion ? (
      <NavLink href={entry.href} className={className} aria-current={active ? 'page' : undefined}>
        {inner}
      </NavLink>
    ) : (
      <Button variant="ghost" className={`${className} font-normal`} onPress={() => onOpen(entry)}>
        {inner}
      </Button>
    );

  if (!collapsed) return control;
  return (
    // The link or button is the trigger itself: `Tooltip.Trigger` would wrap
    // it in a second focusable element, two tab stops per collapsed item.
    <Tooltip>
      {control}
      <Tooltip.Content placement="right">{entry.fullName}</Tooltip.Content>
    </Tooltip>
  );
}

export default function AppSidebar({
  accessiblePages,
  freelancer,
  user,
  collapsed,
  onToggle,
}: {
  accessiblePages: ResolvedAccess[];
  freelancer: boolean;
  user: { name: string; groupName: string; photoURL?: string | null };
  collapsed: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();
  const openRoute = useOpenRoute();

  // The destinations this person may see, grouped as the sidebar shows them.
  // Page routes are matched against the permission-resolved pages (exactly what
  // the old sidebar did); universal pages and Home need no grant.
  const { top, groups } = useMemo(() => {
    const granted = new Set(accessiblePages.filter(p => !p.parentPageId).map(p => p.pageId));
    const visible = SIDEBAR_ROUTES.filter(e =>
      e.permission.kind === 'page' ? granted.has(e.permission.pageId) : canOpenRoute(e, { permittedPageIds: [], freelancer }),
    );
    return {
      top: visible.filter(e => !e.teamspaceId),
      groups: [...TEAMSPACES]
        .sort((a, b) => a.order - b.order)
        .map(ts => ({ ts, items: visible.filter(e => e.teamspaceId === ts.id) }))
        .filter(g => g.items.length > 0),
    };
  }, [accessiblePages, freelancer]);

  // Keep the raw persisted map: teamspaces resolve asynchronously, so deriving
  // from the list at first mount would drop every stored preference. Absence
  // means "expanded".
  // Read once at mount. The frame only ever renders on the client (it sits under
  // LazyProviders' ssr:false boundary), so a lazy initialiser cannot mismatch.
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}'); } catch { return {}; }
  });
  const setOpen = (id: string, open: boolean) =>
    setOpenMap(prev => {
      const next = { ...prev, [id]: open };
      try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
      return next;
    });

  const current = resolveRoute(pathname);
  const activeId = current?.parentId ?? current?.id;

  return (
    <aside
      aria-label="Main"
      className={`flex h-screen shrink-0 flex-col border-e border-separator bg-background transition-[width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-14' : 'w-64'}`}
    >
      <div className={`flex h-12 shrink-0 items-center ${collapsed ? 'justify-center' : 'justify-between pl-4 pr-2'}`}>
        {collapsed ? (
          <Button isIconOnly variant="ghost" size="sm" aria-label="Expand sidebar" onPress={onToggle}>
            <Image src="/logo/bluu_uu.svg" alt="Bluu" width={20} height={20} priority style={{ height: '1.25rem', width: 'auto' }} />
          </Button>
        ) : (
          <>
            <Link href="/" prefetch={false} aria-label="Bluu, Home">
              <Image src="/logo/bluu_long.svg" alt="Bluu" width={120} height={28} priority style={{ height: '1.75rem', width: 'auto' }} />
            </Link>
            <Button isIconOnly variant="ghost" size="sm" aria-label="Collapse sidebar" onPress={onToggle}>
              <PanelLeftClose className="size-4" aria-hidden />
            </Button>
          </>
        )}
      </div>

      <nav aria-label="Pages" className="flex-1 overflow-y-auto px-2 pb-2">
        <ul className="flex flex-col gap-0.5">
          {top.map(e => (
            <li key={e.id}>
              <NavItem entry={e} active={activeId === e.id} collapsed={collapsed} onOpen={openRoute} />
            </li>
          ))}
        </ul>

        {groups.map(({ ts, items }) => {
          const list = (
            <ul className="flex flex-col gap-0.5">
              {items.map(e => (
                <li key={e.id}>
                  <NavItem entry={e} active={activeId === e.id} collapsed={collapsed} onOpen={openRoute} />
                </li>
              ))}
            </ul>
          );
          // A collapsed rail has no room for group headings: the groups become
          // runs of icons divided by a rule, and the tooltips carry the names.
          if (collapsed) {
            return (
              <div key={ts.id}>
                <Separator className="my-2" />
                {list}
              </div>
            );
          }
          const isOpen = openMap[ts.id] ?? true;
          return (
            <Disclosure key={ts.id} isExpanded={isOpen} onExpandedChange={open => setOpen(ts.id, open)} className="mt-3">
              <Disclosure.Heading>
                <Button
                  slot="trigger"
                  variant="ghost"
                  size="sm"
                  className="h-8 w-full justify-between px-2.5 text-xs font-medium text-muted"
                >
                  <span className="flex items-center gap-2">
                    <PageIcon name={ts.icon} className="size-3.5 shrink-0" />
                    {ts.name}
                  </span>
                  <Disclosure.Indicator />
                </Button>
              </Disclosure.Heading>
              <Disclosure.Content>
                <Disclosure.Body className="pt-0.5">{list}</Disclosure.Body>
              </Disclosure.Content>
            </Disclosure>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-separator p-2">
        <UserMenu name={user.name} groupName={user.groupName} photoURL={user.photoURL} collapsed={collapsed} />
      </div>
    </aside>
  );
}

/** Persisted collapsed state plus the Cmd/Ctrl+B shortcut. */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const toggle = useCallback(
    () =>
      setCollapsed(prev => {
        try { localStorage.setItem(COLLAPSED_KEY, prev ? '0' : '1'); } catch { /* storage blocked */ }
        return !prev;
      }),
    [],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b' && !isEditable(e.target)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
  return { collapsed, toggle };
}
