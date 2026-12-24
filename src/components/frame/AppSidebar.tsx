'use client';

import { memo, useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, CornerDownRight, PanelLeftClose } from 'lucide-react';
import { Button, Disclosure, Separator, Tooltip } from '@heroui/react';
// A sidebar row is a navigation item, not a text link or a HeroUI button: HeroUI's
// `Link` underlines on hover, and its `Button` centres, never wraps and scales on
// press. React Aria's Link and Button are what those wrap, unstyled — and, unlike
// a plain `next/link` anchor or `<button>`, they take part in the Tooltip's focus
// wiring. Navigation goes through the app's RouterProvider (HeroProviders), which
// arms NavigationWatchdog and never prefetches, so rule 9i holds by construction.
import { Button as RowButton, Link as NavLink } from 'react-aria-components';
import { resolveRoute, teamspaceMark, type RouteAccess, type RouteEntry } from '@/lib/routes';
import { PageIcon } from '@/components/PageIcon';
import { UserMenu } from './UserMenu';
import { useOpenRoute } from './useOpenRoute';
import { readCollapsed, readOpenGroups, saveCollapsed, saveOpenGroups, sidebarGroups } from './sidebarList';
import { useSidebarShortcut } from './useSidebarShortcut';

/**
 * One destination. The same markup and classes render a link and a button (a
 * satellite or a version-gated page) so they cannot drift apart. When the rail
 * is collapsed the FULL name goes in a tooltip — "Admin", "Dashboard" and
 * "Custom Requests" each exist in two portals with the same icon, so the icon
 * alone cannot tell them apart. Tooltip delay comes from `--tooltip-delay`
 * (500ms). Memoised: a navigation changes `active` on two rows, not thirty.
 *
 * `marked` (Quick Access) says which teamspace the page is from: its name on a line
 * above, with a small arrow from it to the page's name, or, on the rail, its icon set
 * into a notch in the page's own.
 */
const NavItem = memo(function NavItem({
  entry,
  active,
  collapsed,
  marked = false,
  onOpen,
  onSelect,
}: {
  entry: RouteEntry;
  active: boolean;
  collapsed: boolean;
  marked?: boolean;
  onOpen: (entry: RouteEntry) => void;
  /** On every press, whether the row is a link or a button. */
  onSelect?: (entry: RouteEntry) => void;
}) {
  const mark = marked ? teamspaceMark(entry) : undefined;

  const className = [
    mark && !collapsed ? 'h-10' : 'h-9',
    'flex w-full items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none transition-colors',
    'focus-visible:ring-2 focus-visible:ring-focus',
    active ? 'bg-default font-medium text-default-foreground' : 'text-foreground hover:bg-fill-hover',
    collapsed ? 'justify-center px-0' : '',
  ].join(' ');

  const inner = (
    <>
      {collapsed && mark ? (
        // The notch is a mask, so it is clear on any row fill. Moved up and left to centre the pair.
        <span className="relative size-4 shrink-0 -translate-x-[3px] -translate-y-0.5">
          <PageIcon
            name={entry.icon ?? undefined}
            className="block size-4 [mask-image:radial-gradient(circle_7.5px_at_18.5px_17.5px,transparent_97%,black)]"
          />
          <PageIcon name={mark.icon} className="absolute left-[13px] top-3 size-[11px] stroke-[2.5] text-muted" />
        </span>
      ) : (
        <PageIcon name={entry.icon ?? undefined} className="size-4 shrink-0" />
      )}
      {collapsed ? (
        <span className="sr-only">{entry.fullName}</span>
      ) : (
        <span className="min-w-0 flex-1 text-left">
          {mark ? <span className="block truncate text-xs font-medium text-muted">{mark.name}</span> : null}
          <span className={mark ? '-mt-1 flex items-center' : 'block'}>
            {mark ? <CornerDownRight className="ml-[1.5px] size-2.5 shrink-0 -translate-y-[3px] stroke-[2.4] text-muted opacity-70" aria-hidden /> : null}
            <span className="block min-w-0 truncate">{entry.shortName}</span>
          </span>
        </span>
      )}
      {entry.opensWindow && !collapsed ? (
        // Marked until the embed bar and shell build A are both live, after which GoLogin opens as a tab.
        <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-label="Opens in its own window" />
      ) : null}
    </>
  );

  const control =
    entry.href && !entry.opensWindow && !entry.minShellVersion ? (
      <NavLink href={entry.href} onPress={() => onSelect?.(entry)} className={className} aria-current={active ? 'page' : undefined}>
        {inner}
      </NavLink>
    ) : (
      <RowButton className={className} onPress={() => { onSelect?.(entry); onOpen(entry); }}>
        {inner}
      </RowButton>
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
});

/**
 * The page's own sidebar. The desktop shell can draw it instead
 * (`useShellSidebar`), from `electron/shell-sidebar.css`: a change to how this one
 * looks belongs there too, until no older shell is left.
 */
export default function AppSidebar({
  access,
  recentIds,
  user,
}: {
  access: RouteAccess;
  /** Pages opened, latest first (`useRecentPages`). */
  recentIds: readonly string[];
  user: { name: string; groupName: string; photoURL?: string | null };
}) {
  const pathname = usePathname();
  const openRoute = useOpenRoute();
  const { collapsed, toggle } = useSidebarCollapsed();

  const { top, quick, groups } = useMemo(() => sidebarGroups(access, recentIds), [access, recentIds]);

  // Read once at mount. The frame only ever renders on the client (it sits under
  // LazyProviders' ssr:false boundary), so a lazy initialiser cannot mismatch.
  const [openMap, setOpenMap] = useState(readOpenGroups);
  // One teamspace is open at a time: opening one closes the rest.
  const setOpen = useCallback((id: string, open: boolean) =>
    setOpenMap(prev => {
      if ((prev[id] ?? false) === open) return prev;
      const next = open ? { [id]: true } : { ...prev, [id]: false };
      saveOpenGroups(next);
      return next;
    }), []);
  // Opening a page closes its teamspace: the page is in Quick Access from then on.
  const closeGroupOf = useCallback((entry: RouteEntry) => {
    if (entry.teamspaceId) setOpen(entry.teamspaceId, false);
  }, [setOpen]);

  const current = resolveRoute(pathname);
  const activeId = current?.parentId ?? current?.id;

  return (
    <aside
      aria-label="Main"
      className={`flex h-screen shrink-0 flex-col border-e border-separator bg-background transition-[width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-14' : 'w-64'}`}
    >
      <div className={`flex h-12 shrink-0 items-center ${collapsed ? 'justify-center' : 'justify-between pl-4 pr-2'}`}>
        {collapsed ? (
          <Button isIconOnly variant="ghost" size="sm" aria-label="Expand sidebar" onPress={toggle}>
            <Image src="/logo/bluu_uu.svg" alt="Bluu" width={20} height={20} priority style={{ height: '1.25rem', width: 'auto' }} />
          </Button>
        ) : (
          <>
            <Link href="/" prefetch={false} aria-label="Bluu, Home">
              <Image src="/logo/bluu_long.svg" alt="Bluu" width={1920} height={454} priority style={{ height: '1.75rem', width: 'auto' }} />
            </Link>
            <Button isIconOnly variant="ghost" size="sm" aria-label="Collapse sidebar" onPress={toggle}>
              <PanelLeftClose className="size-4" aria-hidden />
            </Button>
          </>
        )}
      </div>

      <nav aria-label="Pages" className="flex min-h-0 flex-1 flex-col">
        {/* These and Quick Access stay put; only the teamspaces, at the bottom, scroll. */}
        <ul className="flex shrink-0 flex-col gap-0.5 px-2">
          {top.map(e => (
            <li key={e.id}>
              <NavItem entry={e} active={activeId === e.id} collapsed={collapsed} onOpen={openRoute} />
            </li>
          ))}
        </ul>

        {quick.length > 0 ? (
          <section aria-label="Quick Access" className="shrink-0 px-2">
            {collapsed ? (
              <Separator className="my-2" />
            ) : (
              <h3 className="mt-3 flex h-8 items-center px-2.5 text-xs font-medium text-muted">Quick Access</h3>
            )}
            <ul className="flex flex-col gap-0.5">
              {quick.map(e => (
                <li key={e.id}>
                  <NavItem entry={e} active={activeId === e.id} collapsed={collapsed} marked onOpen={openRoute} onSelect={closeGroupOf} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
          {/* An auto margin and not `justify-end`, which would put the overflow out of reach. */}
          <div className="mt-auto">
            {groups.map(({ ts, items }) => {
              const list = (
                <ul className="flex flex-col gap-0.5">
                  {items.map(e => (
                    <li key={e.id}>
                      <NavItem entry={e} active={activeId === e.id} collapsed={collapsed} onOpen={openRoute} onSelect={closeGroupOf} />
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
              const isOpen = openMap[ts.id] ?? false;
              return (
                <Disclosure key={ts.id} isExpanded={isOpen} onExpandedChange={open => setOpen(ts.id, open)}>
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
          </div>
        </div>
      </nav>

      <div className="shrink-0 border-t border-separator p-2">
        <UserMenu name={user.name} groupName={user.groupName} photoURL={user.photoURL} collapsed={collapsed} />
      </div>
    </aside>
  );
}

/** Persisted collapsed state plus the Cmd/Ctrl+B shortcut. */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = useCallback(
    () =>
      setCollapsed(prev => {
        saveCollapsed(!prev);
        return !prev;
      }),
    [],
  );
  useSidebarShortcut(toggle);
  return { collapsed, toggle };
}
