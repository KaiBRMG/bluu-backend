import { matchesUpdateCohort, type UpdateAudience, type UpdateCohort } from '@/lib/appUpdateConfig';

/**
 * Which services run in the desktop shell's hidden service host instead of the
 * page (REDESIGN.md §2.8, §5.9). THE rollout switch, resolved to one user by
 * `GET /api/shell/config`; needs a shell with `electronAPI.services` (1.1.0+)
 * and does nothing on an older one.
 *
 * Widen it one step at a time: one uid, then one group, then `allUsers`.
 * Turning it off reaches each person at their next clock-out, because the shell
 * never moves a service mid-shift. **Before rolling the web app back past the
 * engine split, turn this off and let people clock out**: a page from before the
 * split does not ask the shell and would run a second tracker.
 */
export const SHELL_SERVICES = {
  tracking: { allUsers: false, uids: [], groups: ['admin', 'OFAM'] },
  notifications: { allUsers: false, uids: [], groups: ['admin', 'OFAM'] },  
  snips: { allUsers: false, uids: [], groups: ['admin', 'OFAM'] },
  presence: { allUsers: false, uids: [], groups: ['admin', 'OFAM'] },
} satisfies Record<string, UpdateCohort>;

/**
 * Who gets the sidebar drawn by the desktop shell instead of the page (needs a
 * shell with `electronAPI.shellSidebar`). Read once per page load, so turning it
 * off reaches each person at their next reload.
 */
export const SHELL_SIDEBAR: UpdateCohort = { allUsers: false, uids: [], groups: ['admin', 'OFAM'] };

/**
 * Who may have several pages open as tabs. It turns on every service and the
 * shell's sidebar for them too, whatever the lists above say: each tab would
 * otherwise run its own copy.
 */
export const SHELL_TABS: UpdateCohort = { allUsers: false, uids: [], groups: ['admin', 'OFAM'] };
/** Opening one more replaces the tab longest out of use (electron/tabs.js). */
const MAX_TABS = 10;

export type ShellServiceName = keyof typeof SHELL_SERVICES;
export interface ShellConfig {
  services: Record<ShellServiceName, boolean>;
  sidebar: boolean;
  /** 1 = one page, no tabs. */
  maxTabs: number;
}

/** The cohort lists name colleagues, so they are matched here, never sent. */
export function resolveShellConfigFor(
  user: UpdateAudience | null,
  config: Record<ShellServiceName, UpdateCohort> = SHELL_SERVICES,
  tabsCohort: UpdateCohort = SHELL_TABS,
): ShellConfig {
  const tabs = matchesUpdateCohort(tabsCohort, user);
  const entries = Object.entries(config).map(([name, cohort]) => [name, tabs || matchesUpdateCohort(cohort, user)]);
  return {
    services: Object.fromEntries(entries) as ShellConfig['services'],
    sidebar: tabs || matchesUpdateCohort(SHELL_SIDEBAR, user),
    maxTabs: tabs ? MAX_TABS : 1,
  };
}
