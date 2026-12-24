// ─── Teamspace definitions (code-only, not stored in Firestore) ─────

export interface TeamspaceDef {
  id: string;
  name: string;
  icon: string;
  order: number;
}

export interface PageDef {
  pageId: string;
  title: string;
  teamspaceId: string;
  href: string | null;
  icon: string | null;
  order: number;
  /**
   * Set when this page is a **sub-item of another page** rather than a
   * destination of its own — a capability *inside* a page that an admin grants
   * separately, like GoLogin's four management capabilities.
   *
   * A sub-item is an ordinary tier-2 page in every mechanical respect: it has a
   * `page-permissions/{pageId}` doc, it lands in `permittedPageIds`, and it gets
   * a row on `/admin-portal/sharing` (indented under its parent). What
   * `parentPageId` changes is that it is **not navigational** — it carries no
   * `href`, and the sidebar skips it, because there is nowhere to go. The
   * surface it unlocks lives behind the parent page and checks the grant itself.
   *
   * Holding a sub-item is meaningless without the parent, and nothing enforces
   * that pairing automatically: grant both, and gate the server route on both
   * (GoLogin does this with `requireGoLoginAccess` + `requireGoLoginCapability`).
   */
  parentPageId?: string;
}

/**
 * A page that sits **outside** the teamspace/permission system entirely, like
 * Home: every authenticated employee can reach it.
 *
 * These are deliberately **not** in `PAGES`. That is the whole mechanism — no
 * `page-permissions/{pageId}` doc, no `permittedPageIds` entry, and no row on
 * the Sharing page, so there is nothing for an admin to grant or revoke. The
 * sidebar renders them directly under Home and `AppFrame` exempts their hrefs
 * from the route guard (`ALWAYS_ACCESSIBLE`).
 *
 * Adding one is a decision that the page is org-wide. If access should ever be
 * narrowed, move it back into `PAGES` — and remember that a page moving in
 * either direction leaves an orphan in Firestore; see
 * [permissions.md](../../documentation/permissions.md).
 */
export interface UniversalPageDef {
  title: string;
  href: string;
  icon: string;
  /** Hidden from freelancers, and refused to them by its API. */
  employeesOnly?: boolean;
}

export const UNIVERSAL_PAGES: UniversalPageDef[] = [
  // Moved out of the Apps teamspace on 2026-08-26: the whole organisation uses
  // Resources, and the page filters its own contents by group anyway.
  { title: 'Resources', href: '/applications/apps-resources', icon: 'FileSearch', employeesOnly: true },
  // Every employee's own task list; admins manage everyone's. Authorization is
  // the data layer's (`lib/taskAccess.ts` + /api/tasks) — see documentation/tasks.md.
  { title: 'Tasks', href: '/applications/apps-tasks', icon: 'ListTodo' },
];

/** The org-wide pages this person sees. */
export function universalPagesFor(freelancer: boolean): UniversalPageDef[] {
  return freelancer ? UNIVERSAL_PAGES.filter(p => !p.employeesOnly) : UNIVERSAL_PAGES;
}

export const TEAMSPACES: TeamspaceDef[] = [
  { id: 'admin-portal', name: 'Admin Portal', icon: 'ShieldUser', order: 0 },
  { id: 'ca-portal', name: 'CA Portal', icon: 'Headset', order: 1 },
  { id: 'smm-portal', name: 'SMM Portal', icon: 'Megaphone', order: 2 },
  { id: 'creator-portal', name: 'Creator Portal', icon: 'Clapperboard', order: 3 },
  { id: 'bluu-labs', name: 'Bluu Labs', icon: 'Dna', order: 4 },
  { id: 'apps', name: 'Apps', icon: 'LayoutGrid', order: 5 },
];

export const PAGES: PageDef[] = [
  // Admin Portal
  { pageId: 'user-management', title: 'User Management', teamspaceId: 'admin-portal', href: '/admin-portal/user-management', icon: 'UserRoundCog', order: 0 },
  { pageId: 'sharing', title: 'Sharing', teamspaceId: 'admin-portal', href: '/admin-portal/sharing', icon: 'Share2', order: 1 },
  { pageId: 'shift-management', title: 'Shift Management', teamspaceId: 'admin-portal', href: '/admin-portal/shift-management', icon: 'CalendarCog', order: 2 },
  { pageId: 'admin-notifications', title: 'Notifications', teamspaceId: 'admin-portal', href: '/admin-portal/notifications', icon: 'BellPlus', order: 3 },
  { pageId: 'training', title: 'Training', teamspaceId: 'admin-portal', href: '/admin-portal/training', icon: 'GraduationCap', order: 4 },
  // Resource Management was merged into the Resources app page (apps-resources)
  // on 2026-08-26 — management is gated by group there, not by a separate page.

  // CA Portal
  { pageId: 'ca-admin', title: 'Admin', teamspaceId: 'ca-portal', href: '/ca-portal/admin', icon: 'Cog', order: 0 },
  { pageId: 'ca-dashboard', title: 'Dashboard', teamspaceId: 'ca-portal', href: '/ca-portal/dashboard', icon: 'LayoutDashboard', order: 1 },
  // Disputes were merged into the CA dashboard on 2026-09-18 — the open review
  // queue is its right-hand column and the full workspace is a dialog behind
  // it, so there is no page left to grant. `/ca-portal/disputes` survives as a
  // redirect, because five notification `actionUrl`s still point at it.
  // Chatter / Fan Analytics (2026-10; OnlyMonster since 2026-11). Agents see a
  // named sales board and fans of the creators they are rostered on; `ca-admin`
  // holders see everything. See documentation/onlymonster.md.
  // The Shift Management roster with creators as rows: who works each account,
  // and the hours nobody does. Agents read it; `shift-management` holders also
  // edit from it. See documentation/ca-salary.md §14.
  { pageId: 'ca-shift-calendar', title: 'Shift Calendar', teamspaceId: 'ca-portal', href: '/ca-portal/shift-calendar', icon: 'CalendarRange', order: 1.5 },
  { pageId: 'ca-chatter-analytics', title: 'Chatter Analytics', teamspaceId: 'ca-portal', href: '/ca-portal/chatter-analytics', icon: 'MessagesSquare', order: 2 },
  { pageId: 'ca-fan-analytics', title: 'Fan Analytics', teamspaceId: 'ca-portal', href: '/ca-portal/fan-analytics', icon: 'UsersRound', order: 3 },
  { pageId: 'ca-custom-requests', title: 'Custom Requests', teamspaceId: 'ca-portal', href: '/ca-portal/custom-requests', icon: 'ImagePlay', order: 4 },
  { pageId: 'ca-campaigns', title: 'Campaigns', teamspaceId: 'ca-portal', href: '/ca-portal/campaigns', icon: 'SquareStar', order: 5 },
  // { pageId: 'calendar', title: 'Calendar', teamspaceId: 'ca-portal', href: '/ca-portal/calendar', icon: null, order: 2 },
  
  // SMM Portal
  { pageId: 'smm-admin', title: 'Admin', teamspaceId: 'smm-portal', href: '/smm-portal/admin', icon: 'Cog', order: 0 },
  { pageId: 'smm-dashboard', title: 'Dashboard', teamspaceId: 'smm-portal', href: '/smm-portal/dashboard', icon: 'LayoutDashboard', order: 1 },
  { pageId: 'smm-xaccounts', title: 'Viral Accounts', teamspaceId: 'smm-portal', href: '/smm-portal/xaccounts', icon: 'BookHeart', order: 2 },
  { pageId: 'smm-growth-tracking', title: 'Growth Tracking', teamspaceId: 'smm-portal', href: '/smm-portal/growth-tracking', icon: 'ChartNoAxesCombined', order: 3 },

  
  // Creator Portal
  { pageId: 'creators-custom-requests', title: 'Custom Requests', teamspaceId: 'creator-portal', href: '/creator-portal/custom-requests', icon: 'ImagePlay', order: 0 },
  { pageId: 'creators-content-planning', title: 'Content Planning', teamspaceId: 'creator-portal', href: '/creator-portal/content-planning', icon: 'CalendarCheck', order: 1 },
  // Moved here from Apps on 2026-09-28, beside the Onboarding page it feeds.
  // The pageId keeps its old `apps-` prefix ON PURPOSE: it is the key of the
  // `page-permissions` doc and of every user's `permittedPageIds` entry, so
  // renaming it would silently revoke the page from everyone who holds it.
  // `/applications/apps-model-submissions` survives as a redirect (next.config).
  { pageId: 'apps-model-submissions', title: 'Model Submissions', teamspaceId: 'creator-portal', href: '/creator-portal/model-submissions', icon: 'FileUser', order: 2 },
  // Approved applicants' personal onboarding forms, and the hello@ Inbox.
  { pageId: 'creators-onboarding', title: 'Onboarding', teamspaceId: 'creator-portal', href: '/creator-portal/onboarding', icon: 'ClipboardCheck', order: 3 },
  // Moved here from the Admin Portal on 2026-09-29. The pageId keeps its
  // `admin-` prefix for the same reason as `apps-model-submissions` above —
  // it is the permission key, and the five /api/admin/creators routes gate on
  // it by name. `/admin-portal/creator-management` survives as a redirect.
  { pageId: 'admin-creator-management', title: 'Creator Management', teamspaceId: 'creator-portal', href: '/creator-portal/creator-management', icon: 'UserStar', order: 4 },
  // Per-creator OnlyFans performance from OnlyMonster, continuous with the Infloww / BuddyX
  // history. Internal only — not exposed in the Telegram Mini App.
  { pageId: 'creators-of-analytics', title: 'Creator Earnings', teamspaceId: 'creator-portal', href: '/creator-portal/onlyfans-analytics', icon: 'ChartColumnBig', order: 5 },

  // Bluu Labs
  // Moved here from Apps on 2026-12-24. The pageId and the href keep their old
  // `apps` names ON PURPOSE: the id is the permission key (see
  // `apps-model-submissions` above), and links to the path are already out there.
  { pageId: 'apps-prompt-library', title: 'Prompt Library', teamspaceId: 'bluu-labs', href: '/applications/apps-prompt-library', icon: 'Astroid', order: 0 },
  // The Prompt Library with one image per prompt: same code, its own data and permission.
  { pageId: 'visual-caption-library', title: 'Visual Caption Library', teamspaceId: 'bluu-labs', href: '/applications/visual-caption-library', icon: 'Captions', order: 1 },

  // Apps
  { pageId: 'time-tracking', title: 'Time Tracking', teamspaceId: 'apps', href: '/applications/time-tracking', icon: 'ClockFading', order: 0 },
  { pageId: 'apps-password-manager', title: 'Password Manager', teamspaceId: 'apps', href: '/applications/password-manager', icon: 'KeyRound', order: 2 },
  // Resources left this teamspace on 2026-08-26 — it is org-wide now, so it
  // lives in UNIVERSAL_PAGES above and has no page permission at all.
  // The page is the *library* — capture itself happens natively, from the tray
  // item or the global shortcut, with no page open. Holding this page is what
  // arms both of those (the renderer only pushes the config to Electron when
  // `permittedPageIds` contains it), so revoking it genuinely disarms the tool
  // rather than just hiding the list. See documentation/snipping-tool.md.
  { pageId: 'apps-snipping-tool', title: 'Snipping Tool', teamspaceId: 'apps', href: '/applications/snipping-tool', icon: 'ImageUpscale', order: 8 },
  // GoLogin opens in its own Electron window, so it has no
  // href — the sidebar special-cases it via SATELLITE_PAGES. Its icon is the
  // brand SVG at /Icons/gologin.svg (no lucide equivalent).
  { pageId: 'apps-gologin', title: 'GoLogin', teamspaceId: 'apps', href: null, icon: 'GoLogin', order: 6 },
  // Four sub-items of GoLogin, not pages: capabilities inside the GoLogin window.
  // They replaced the single `apps-gologin-management` grant on 2026-09-30,
  // which bundled seats with profile deletion. Ids are mirrored as
  // `GOLOGIN_CAPABILITIES` in `lib/gologin/types.ts`, the one list both the
  // window and the routes read. Admins hold all four unconditionally — see
  // `requireGoLoginCapability`. No href, so the sidebar skips them.
  { pageId: 'apps-gologin-members', title: 'Add & Remove Members', teamspaceId: 'apps', href: null, icon: 'UserRoundCog', order: 7, parentPageId: 'apps-gologin' },
  { pageId: 'apps-gologin-profiles', title: 'Create, Edit & Delete Profiles', teamspaceId: 'apps', href: null, icon: 'Settings2', order: 7.1, parentPageId: 'apps-gologin' },
  { pageId: 'apps-gologin-folders', title: 'Create, Edit & Delete Folders', teamspaceId: 'apps', href: null, icon: 'FolderCog', order: 7.2, parentPageId: 'apps-gologin' },
  { pageId: 'apps-gologin-sharing', title: 'Share Profiles & Folders', teamspaceId: 'apps', href: null, icon: 'Share2', order: 7.3, parentPageId: 'apps-gologin' },

];

export function getTeamspace(id: string): TeamspaceDef | undefined {
  return TEAMSPACES.find(ts => ts.id === id);
}

export function getPagesByTeamspace(teamspaceId: string): PageDef[] {
  return PAGES.filter(p => p.teamspaceId === teamspaceId).sort((a, b) => a.order - b.order);
}

export function getPageDef(pageId: string): PageDef | undefined {
  return PAGES.find(p => p.pageId === pageId);
}

/**
 * The sub-items of a page, in order. See `PageDef.parentPageId`.
 */
export function getChildPages(pageId: string): PageDef[] {
  return PAGES.filter(p => p.parentPageId === pageId).sort((a, b) => a.order - b.order);
}

/** A page that is a destination — i.e. everything the sidebar should render. */
export function isNavigablePage(page: { parentPageId?: string }): boolean {
  return !page.parentPageId;
}
