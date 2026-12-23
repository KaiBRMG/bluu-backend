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
  tracking: { allUsers: false, uids: [], groups: ['admin'] },
  notifications: { allUsers: false, uids: [], groups: [] },
  snips: { allUsers: false, uids: [], groups: [] },
  presence: { allUsers: false, uids: [], groups: [] },
} satisfies Record<string, UpdateCohort>;

/**
 * Who gets the sidebar drawn by the desktop shell instead of the page (needs a
 * shell with `electronAPI.shellSidebar`). Read once per page load, so turning it
 * off reaches each person at their next reload.
 */
export const SHELL_SIDEBAR: UpdateCohort = { allUsers: false, uids: [], groups: [] };

/**
 * Who may have several pages open as tabs. Only counts for someone who also has
 * the shell's sidebar: with the page's own, every tab would draw a copy. The
 * shell opens a second tab only while its host runs time tracking, so `tracking`
 * must be on for them too; `notifications`, `snips` and `presence` should be.
 */
export const SHELL_TABS: UpdateCohort = { allUsers: false, uids: [], groups: [] };
/** No product limit (REDESIGN.md D17); the shell has its own ceiling at the same number. */
const MAX_TABS = 50;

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
): ShellConfig {
  const entries = Object.entries(config).map(([name, cohort]) => [name, matchesUpdateCohort(cohort, user)]);
  const sidebar = matchesUpdateCohort(SHELL_SIDEBAR, user);
  return {
    services: Object.fromEntries(entries) as ShellConfig['services'],
    sidebar,
    maxTabs: sidebar && matchesUpdateCohort(SHELL_TABS, user) ? MAX_TABS : 1,
  };
}
