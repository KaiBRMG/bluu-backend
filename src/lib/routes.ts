/**
 * The route list — ONE list of page names for the whole app (REDESIGN.md §4.3,
 * final-redesign.md §8.1).
 *
 * Three surfaces need a page's name: the embed bar's tabs, the page header and
 * *Go to*. All of them (and the sidebar) read this list instead of each page
 * hard-coding its own title. It is DERIVED from `definitions.ts` plus the
 * universal pages and an explicit list of the routes `definitions.ts` does not
 * know about (Home, Settings and the record sub-routes), so a page added to
 * `PAGES` appears here with no second edit.
 *
 * Pure module: no React, no Firestore, no network. It changes with each deploy
 * and lives in the renderer (rule 9c) — the shell never holds a copy; it is
 * sent `{ pageId, path }` and validates the path itself (final-redesign.md F10).
 *
 * Naming:
 *   shortName  "Dashboard"            sidebar, header (the surroundings disambiguate)
 *   fullName   "CA Portal · Dashboard" Go to, collapsed tooltips — unique app-wide
 *   tabName    "CA · Dashboard"        embed-bar tabs
 * Apps, Bluu Labs and the org-wide pages have unique titles, so their three names match.
 */

import {
  PAGES,
  TEAMSPACES,
  UNIVERSAL_PAGES,
  isNavigablePage,
  type PageDef,
} from './definitions';
import { SNIPPING_TOOL_MIN_APP_VERSION } from './snips';

export type PagePattern = 'today' | 'report' | 'index' | 'queue' | 'schedule' | 'form';

export type RoutePermission =
  /** Anyone signed in to the internal app (Home, Settings). */
  | { kind: 'always' }
  /** An org-wide page with no page permission (UNIVERSAL_PAGES). */
  | { kind: 'universal'; employeesOnly?: boolean }
  /** Gated by a `page-permissions` doc, via `permittedPageIds`. */
  | { kind: 'page'; pageId: string };

export interface RouteEntry {
  /** pageId for a PAGES entry; a synthetic id for Home, Settings, universal and record routes. */
  id: string;
  /**
   * Path prefix. The most specific (longest) match wins, so a record route
   * (`/ca-portal/fan-analytics/`) beats its parent (`/ca-portal/fan-analytics`).
   */
  match: string;
  /** Where the page lives. Absent on a record route: it has no address of its own. */
  href?: string;
  shortName: string;
  fullName: string;
  tabName: string;
  permission: RoutePermission;
  /** Its §4.4 page pattern, where the redesign has assigned one. */
  pattern?: PagePattern;
  /** Refused, with the "shell too old" state, on an older Electron shell. */
  minShellVersion?: string;
  /**
   * Opens its own Electron window rather than navigating (GoLogin, until step 9):
   * the window's key, as `main.js` names it in `openSatellite`.
   */
  opensWindow?: string;
  /** Kept routable and grantable, but listed in neither the sidebar nor Go to. */
  hidden?: boolean;
  /** Listed in Go to but not as a sidebar destination (Settings: reached from the user menu). */
  notInSidebar?: boolean;
  /** A record route's parent entry id; the record takes the parent's permission. */
  parentId?: string;
  /** The teamspace a portal/app page sits in, for the sidebar's groups. */
  teamspaceId?: string;
  /** The `definitions.ts` icon name (sidebar). */
  icon?: string | null;
}

// ─── Inputs that definitions.ts does not carry ───────────────────────────────

/** Short prefix for tab names. A teamspace missing here falls back to its full name. */
const TEAMSPACE_TAB_PREFIX: Record<string, string> = {
  'admin-portal': 'Admin',
  'ca-portal': 'CA',
  'smm-portal': 'SMM',
  'creator-portal': 'Creator',
};

/**
 * Teamspaces whose page titles are unique app-wide, so no portal prefix is
 * needed in the full name ("Time Tracking", not "Apps · Time Tracking").
 */
const UNPREFIXED_TEAMSPACES = new Set(['apps', 'bluu-labs']);

/** Page patterns from REDESIGN.md §4.4 "Which page uses which" (first-listed pattern for multi-tab pages). */
const PATTERNS: Record<string, PagePattern> = {
  home: 'today',
  'ca-dashboard': 'today',
  'smm-dashboard': 'today',
  'time-tracking': 'today',
  'ca-my-salary': 'report',
  'ca-chatter-analytics': 'report',
  'creators-of-analytics': 'report',
  'smm-growth-tracking': 'report',
  'ca-fan-analytics': 'report',
  'ca-admin': 'report',
  'creators-custom-requests': 'queue',
  'ca-custom-requests': 'index',
  'ca-campaigns': 'index',
  'creators-content-planning': 'index',
  'user-management': 'index',
  'admin-creator-management': 'index',
  'smm-xaccounts': 'index',
  'apps-model-submissions': 'queue',
  'creators-onboarding': 'index',
  resources: 'index',
  'apps-prompt-library': 'index',
  'visual-caption-library': 'index',
  'apps-snipping-tool': 'index',
  tasks: 'index',
  'admin-notifications': 'index',
  training: 'index',
  'shift-management': 'schedule',
  'ca-shift-calendar': 'schedule',
  'smm-admin': 'index',
  sharing: 'form',
  settings: 'form',
};

/**
 * Minimum shell versions (final-redesign.md F7). The single source:
 * `useOpenRoute` refuses below them, and the pages re-check their own floor.
 */
const MIN_SHELL_VERSION: Record<string, string> = {
  // Needs main-process code no earlier build has (Orbita downloader, session lease).
  'apps-gologin': '0.12.0',
  // Capture is entirely main-process work.
  'apps-snipping-tool': SNIPPING_TOOL_MIN_APP_VERSION,
};

/**
 * Pages that open their own Electron window instead of navigating (until step 9):
 * the route that window loads, and the key `main.js` gives it. The single source —
 * `useOpenRoute` branches on `entry.opensWindow`, so a window page needs only this
 * line here (plus its prefix in `main.js`'s `SATELLITE_PREFIXES`).
 */
const OPENS_WINDOW: Record<string, { path: string; key: string }> = {
  'apps-gologin': { path: '/gologin', key: 'gologin' },
};

/**
 * Hidden from the sidebar and Go to (Q-10). The PAGES entry and its Sharing
 * row stay: removing it would orphan `page-permissions` and revoke silently.
 */
const HIDDEN = new Set(['apps-password-manager']);

/**
 * Record sub-routes: their own names and patterns, the parent's permission
 * (final-redesign.md H2). A record's own name (a fan, an agent) is added by the
 * page once it has loaded; these are the names shown until then.
 */
const RECORD_ROUTES: Array<{
  id: string;
  parentId: string;
  match: string;
  shortName: string;
  href?: string;
  pattern?: PagePattern;
}> = [
  // Q-7: My Salary is its own entry (and so its own tab), with CA Dashboard's permission.
  { id: 'ca-my-salary', parentId: 'ca-dashboard', match: '/ca-portal/dashboard/salary', href: '/ca-portal/dashboard/salary', shortName: 'My Salary' },
  { id: 'ca-chatter-analytics-agent', parentId: 'ca-chatter-analytics', match: '/ca-portal/chatter-analytics/', shortName: 'Agent', pattern: 'report' },
  { id: 'ca-fan-analytics-fan', parentId: 'ca-fan-analytics', match: '/ca-portal/fan-analytics/', shortName: 'Fan', pattern: 'report' },
  { id: 'training-module', parentId: 'training', match: '/admin-portal/training/', shortName: 'Module' },
  { id: 'apps-prompt-library-llm', parentId: 'apps-prompt-library', match: '/applications/apps-prompt-library/', shortName: 'Prompts', pattern: 'index' },
];

// ─── Build ───────────────────────────────────────────────────────────────────

function teamspaceName(id: string): string {
  return TEAMSPACES.find(t => t.id === id)?.name ?? id;
}

function sameNames(title: string) {
  return { shortName: title, fullName: title, tabName: title };
}

function namesFor(teamspaceId: string, title: string) {
  if (UNPREFIXED_TEAMSPACES.has(teamspaceId)) return sameNames(title);
  return {
    shortName: title,
    fullName: `${teamspaceName(teamspaceId)} · ${title}`,
    tabName: `${TEAMSPACE_TAB_PREFIX[teamspaceId] ?? teamspaceName(teamspaceId)} · ${title}`,
  };
}

/** A synthetic id for a universal page, from its href ("/applications/apps-tasks" → "tasks"). */
function universalId(href: string): string {
  const slug = href.split('/').filter(Boolean).pop() ?? href;
  return slug.replace(/^apps-/, '');
}

function pageEntry(page: PageDef): RouteEntry | null {
  // GoLogin has no href in PAGES; it matches the route its window loads.
  const match = page.href ?? OPENS_WINDOW[page.pageId]?.path;
  // Never throw at module load: the sidebar imports this, so a bad PAGES entry
  // would take down the chrome for everyone. Skip it; the test suite fails on it.
  if (!match) {
    console.error(`[routes] navigable page ${page.pageId} has neither an href nor a window route`);
    return null;
  }
  const entry: RouteEntry = {
    id: page.pageId,
    match,
    ...namesFor(page.teamspaceId, page.title),
    permission: { kind: 'page', pageId: page.pageId },
    teamspaceId: page.teamspaceId,
    icon: page.icon,
  };
  if (page.href) entry.href = page.href;
  if (PATTERNS[page.pageId]) entry.pattern = PATTERNS[page.pageId];
  if (MIN_SHELL_VERSION[page.pageId]) entry.minShellVersion = MIN_SHELL_VERSION[page.pageId];
  if (OPENS_WINDOW[page.pageId]) entry.opensWindow = OPENS_WINDOW[page.pageId].key;
  if (HIDDEN.has(page.pageId)) entry.hidden = true;
  return entry;
}

function buildRoutes(): RouteEntry[] {
  const out: RouteEntry[] = [
    {
      id: 'home',
      match: '/',
      href: '/',
      ...sameNames('Home'),
      permission: { kind: 'always' },
      pattern: PATTERNS.home,
      icon: 'House',
    },
  ];

  for (const u of UNIVERSAL_PAGES) {
    const id = universalId(u.href);
    out.push({
      id,
      match: u.href,
      href: u.href,
      ...sameNames(u.title),
      permission: u.employeesOnly ? { kind: 'universal', employeesOnly: true } : { kind: 'universal' },
      pattern: PATTERNS[id],
      icon: u.icon,
    });
  }

  const ordered = [...TEAMSPACES].sort((a, b) => a.order - b.order);
  for (const ts of ordered) {
    PAGES.filter(p => p.teamspaceId === ts.id && isNavigablePage(p))
      .sort((a, b) => a.order - b.order)
      .forEach(p => {
        const entry = pageEntry(p);
        if (entry) out.push(entry);
      });
  }

  // Settings is in neither PAGES nor UNIVERSAL_PAGES: it is reached from the
  // user menu and exempted by the guard (final-redesign.md F6).
  out.push({
    id: 'settings',
    match: '/applications/settings',
    href: '/applications/settings',
    ...sameNames('Settings'),
    permission: { kind: 'always' },
    pattern: PATTERNS.settings,
    icon: 'Settings2',
    notInSidebar: true,
  });

  for (const r of RECORD_ROUTES) {
    const parent = out.find(e => e.id === r.parentId);
    if (!parent) continue; // the parent page was removed; the test suite catches this
    const entry: RouteEntry = {
      id: r.id,
      match: r.match,
      ...namesFor(parent.teamspaceId ?? 'apps', r.shortName),
      permission: parent.permission,
      parentId: parent.id,
      teamspaceId: parent.teamspaceId,
    };
    if (r.href) entry.href = r.href;
    const pattern = r.pattern ?? PATTERNS[r.id];
    if (pattern) entry.pattern = pattern;
    out.push(entry);
  }

  return out;
}

export const ROUTES: readonly RouteEntry[] = buildRoutes();

// ─── Lookups ─────────────────────────────────────────────────────────────────

function normalise(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] || '/';
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

function matches(entryMatch: string, path: string): boolean {
  if (entryMatch === '/') return path === '/';
  if (entryMatch.endsWith('/')) return path.startsWith(entryMatch) && path.length > entryMatch.length;
  return path === entryMatch || path.startsWith(entryMatch + '/');
}

/**
 * The route-list entry for a pathname: the most specific match, or undefined
 * for a path outside the internal frame (auth, onboarding, unknown).
 * Used for the header title and for "already open" (D3) tab matching.
 */
export function resolveRoute(pathname: string): RouteEntry | undefined {
  const path = normalise(pathname);
  let best: RouteEntry | undefined;
  for (const e of ROUTES) {
    if (!matches(e.match, path)) continue;
    if (!best || e.match.length > best.match.length) best = e;
  }
  return best;
}

export function getRoute(id: string): RouteEntry | undefined {
  return ROUTES.find(e => e.id === id);
}

/** The teamspace a page sits in, as Quick Access marks it: "CA Portal" and its icon. */
export function teamspaceMark(entry: RouteEntry): { name: string; icon: string } | undefined {
  const ts = TEAMSPACES.find(t => t.id === entry.teamspaceId);
  return ts && { name: ts.name, icon: ts.icon };
}

/** What `canOpenRoute` needs to know about the person. */
export interface RouteAccess {
  permittedPageIds: readonly string[];
  freelancer: boolean;
}

/** May this person open this entry? The one rule behind the sidebar and Go to. */
export function canOpenRoute(entry: RouteEntry, access: RouteAccess): boolean {
  const p = entry.permission;
  if (p.kind === 'always') return true;
  if (p.kind === 'universal') return !(p.employeesOnly && access.freelancer);
  return access.permittedPageIds.includes(p.pageId);
}

/** Sidebar destinations (excludes hidden, Settings and record routes), in sidebar order. */
export const SIDEBAR_ROUTES: readonly RouteEntry[] = ROUTES.filter(
  e => !e.hidden && !e.notInSidebar && !e.parentId,
);

/**
 * What *Go to* may list: every entry with somewhere to go (an href, or a window
 * it opens), Settings included, hidden pages and address-less records excluded.
 */
export const GO_TO_ROUTES: readonly RouteEntry[] = ROUTES.filter(
  e => (!!e.href || !!e.opensWindow) && !e.hidden,
);
