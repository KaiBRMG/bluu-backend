'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { watchNavigation } from '@/components/NavigationWatchdog';
import { getRoute, teamspaceMark, type RouteAccess, type RouteEntry } from '@/lib/routes';
import { shellSidebarPreferred } from '@/lib/services/shellConfig';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';
import type { ShellSidebarList, ShellSidebarRow } from '@/types/electron';
import { readCollapsed, readOpenGroups, sidebarGroups } from './sidebarList';
import { menuIconKey, type ShellIcons } from './shellIcons';
import { ACCOUNT_MENU, useAccountActions } from './useAccountActions';
import { useOpenRoute } from './useOpenRoute';

/** What dims the page itself: HeroUI's and (until Phase 10) Radix's backdrops. Menus have none. */
const BACKDROPS = ['modal-backdrop', 'drawer-backdrop', 'alert-dialog-backdrop', 'sheet-backdrop', 'dialog-overlay', 'sheet-overlay', 'alert-dialog-overlay']
  .map(slot => `[data-slot="${slot}"]`).join(',');

const bridge = () => (typeof window === 'undefined' ? undefined : window.electronAPI?.shellSidebar);

/**
 * The page's half of the desktop shell's sidebar (documentation/electron.md "The
 * shell's sidebar"). It fills the list, does the opening when a row is clicked,
 * and says when a dialog is up. The page draws `AppSidebar` whenever `shown` is
 * false: in a browser, on an older shell, or with the switch off.
 */
export function useShellSidebar({
  uid,
  access,
  recentIds,
  user,
  ready,
}: {
  uid: string | undefined;
  access: RouteAccess;
  /** Pages opened, latest first (`useRecentPages`). */
  recentIds: readonly string[];
  user: { name: string; groupName: string; photoURL?: string | null };
  /** The permissions and the user doc have loaded. */
  ready: boolean;
}) {
  // Asked during the first render, so a reload paints neither two sidebars nor a gap.
  const [shown, setShown] = useState(() => bridge()?.isShown() ?? false);
  const [enabled, setEnabled] = useState<boolean | null>(shown || null);
  const [icons, setIcons] = useState<ShellIcons | null>(null);
  const openRoute = useOpenRoute();
  const router = useRouter();
  const { actions, updateOpen, setUpdateOpen } = useAccountActions();

  useEffect(() => bridge()?.onShown(setShown), []);

  useEffect(() => {
    if (!uid || !bridge()) return;
    let cancelled = false;
    // Unreadable: leave it as it is.
    void shellSidebarPreferred(uid, bridge()!.isShown()).then(on => { if (!cancelled) setEnabled(on); });
    return () => { cancelled = true; };
  }, [uid]);

  // Before the effect that sends the list: sending it says this page is listening.
  useEffect(
    () => bridge()?.onOpen(target => {
      if ('path' in target) {
        watchNavigation(target.path, 'link');
        router.push(target.path);
        return;
      }
      const act = actions[target.id];
      const entry = getRoute(target.id);
      if (act) act();
      else if (entry) void openRoute(entry);
    }),
    [openRoute, actions, router],
  );

  const list = useMemo<ShellSidebarList | null>(() => {
    if (!enabled || !ready || !icons) return null;
    const icon = (name?: string | null) => (name ? icons[name] ?? null : null);
    const row = (e: RouteEntry): ShellSidebarRow => ({
      id: e.id,
      name: e.shortName,
      fullName: e.fullName,
      icon: icon(e.icon),
      path: e.href,
      ownWindow: !!e.opensWindow,
    });
    const markedRow = (e: RouteEntry): ShellSidebarRow => {
      const mark = teamspaceMark(e);
      return mark ? { ...row(e), teamspace: { name: mark.name, icon: icon(mark.icon) } } : row(e);
    };
    const { top, quick, groups } = sidebarGroups(access, recentIds);
    return {
      top: top.map(row),
      quick: quick.map(markedRow),
      groups: groups.map(({ ts, items }) => ({ id: ts.id, name: ts.name, icon: icon(ts.icon), rows: items.map(row) })),
      menu: ACCOUNT_MENU.map(({ id, label, path, danger }) => ({ id, label, path, danger, icon: icon(menuIconKey(id)) })),
      user: {
        name: user.name,
        groupName: user.groupName,
        initials: getInitials(user.name),
        colour: getAvatarColor(user.name || 'User'),
        photo: user.photoURL || null,
      },
    };
  }, [enabled, ready, icons, access, recentIds, user]);

  useEffect(() => {
    if (enabled === false) bridge()?.update({ enabled: false });
    else if (list) bridge()?.update({ enabled: true, list, layout: { collapsed: readCollapsed(), open: readOpenGroups() } });
  }, [enabled, list]);

  // Dialogs are portalled straight into <body>, so its own children are all there is to watch.
  useEffect(() => {
    if (!shown) return;
    let told: boolean | null = null; // tooltips and menus come through here too, and change nothing
    const tell = () => {
      const covered = !!document.querySelector(BACKDROPS);
      if (covered === told) return;
      told = covered;
      bridge()?.setCovered(covered);
    };
    tell();
    const observer = new MutationObserver(tell);
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, [shown]);

  return { shown, readsIcons: !!enabled && !icons, setIcons, updateOpen, setUpdateOpen };
}
