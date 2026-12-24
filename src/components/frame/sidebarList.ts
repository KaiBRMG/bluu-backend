import { TEAMSPACES } from '@/lib/definitions';
import { SIDEBAR_ROUTES, canOpenRoute, type RouteAccess } from '@/lib/routes';

const QUICK_ACCESS_SIZE = 5;

/**
 * The destinations this person may see, grouped as the sidebar shows them, by the
 * same rule as Go to (`canOpenRoute`). Both sidebars read this: the page's own
 * (`AppSidebar`) and the desktop shell's (`useShellSidebar`).
 *
 * `quick` is Quick Access: the pages opened last, latest first. Home and the
 * org-wide pages are left out, because their rows are always in view above it.
 */
export function sidebarGroups(access: RouteAccess, recentIds: readonly string[] = []) {
  const visible = SIDEBAR_ROUTES.filter(e => canOpenRoute(e, access));
  return {
    top: visible.filter(e => !e.teamspaceId),
    quick: recentIds
      .flatMap(id => visible.find(e => e.id === id && e.teamspaceId) ?? [])
      .slice(0, QUICK_ACCESS_SIZE),
    groups: [...TEAMSPACES]
      .sort((a, b) => a.order - b.order)
      .map(ts => ({ ts, items: visible.filter(e => e.teamspaceId === ts.id) }))
      .filter(g => g.items.length > 0),
  };
}

// In sessionStorage: it outlives a reload but not the app, so every start-up begins with all of them collapsed.
const OPEN_KEY = 'sidebar_teamspace_open';
const COLLAPSED_KEY = 'sidebar_collapsed';

/** The raw persisted map: teamspaces resolve asynchronously, and absence means "collapsed". */
export function readOpenGroups(): Record<string, boolean> {
  try { return JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? '{}') ?? {}; } catch { return {}; }
}
export function saveOpenGroups(open: Record<string, boolean>) {
  try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(open)); } catch { /* storage full or blocked */ }
}
export function readCollapsed(): boolean {
  try { return localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; }
}
export function saveCollapsed(collapsed: boolean) {
  try { localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* storage blocked */ }
}
