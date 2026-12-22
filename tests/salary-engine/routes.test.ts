/**
 * The route list (src/lib/routes.ts) — REDESIGN.md §4.3, final-redesign.md §8.1.
 *
 * The header, the sidebar, *Go to* and the embed bar's tabs all read this one
 * list, so a duplicate full name makes two destinations indistinguishable and a
 * missing PAGES href makes a page nameless. These tests pin both, plus the
 * record routes' parents and the shell-version gates that moved out of the
 * sidebar.
 */

import { PAGES, UNIVERSAL_PAGES } from '@/lib/definitions';
import { SNIPPING_TOOL_MIN_APP_VERSION } from '@/lib/snips';
import {
  ROUTES,
  canOpenRoute,
  getRoute,
  GO_TO_ROUTES,
  resolveRoute,
  SIDEBAR_ROUTES,
} from '@/lib/routes';

describe('route list integrity', () => {
  it('has unique ids', () => {
    const ids = ROUTES.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique full names and tab names', () => {
    const full = ROUTES.map(r => r.fullName);
    expect(new Set(full).size).toBe(full.length);
    const tabs = ROUTES.map(r => r.tabName);
    expect(new Set(tabs).size).toBe(tabs.length);
  });

  it('covers every navigable PAGES href', () => {
    for (const p of PAGES) {
      if (!p.href) continue;
      const entry = resolveRoute(p.href);
      expect(entry?.id).toBe(p.pageId);
    }
  });

  it('covers every universal page', () => {
    for (const u of UNIVERSAL_PAGES) {
      const entry = resolveRoute(u.href);
      expect(entry?.permission.kind).toBe('universal');
      expect(entry?.shortName).toBe(u.title);
    }
  });

  it('skips GoLogin capability sub-items', () => {
    for (const p of PAGES.filter(p => p.parentPageId)) {
      expect(getRoute(p.pageId)).toBeUndefined();
    }
  });

  it('gives every record route an existing parent and the parent permission', () => {
    for (const r of ROUTES.filter(r => r.parentId)) {
      const parent = getRoute(r.parentId!);
      expect(parent).toBeDefined();
      expect(r.permission).toEqual(parent!.permission);
    }
  });

  it('prefixes portal pages and not Apps pages', () => {
    expect(getRoute('ca-dashboard')).toMatchObject({
      shortName: 'Dashboard',
      fullName: 'CA Portal · Dashboard',
      tabName: 'CA · Dashboard',
    });
    expect(getRoute('time-tracking')!.fullName).toBe('Time Tracking');
  });
});

describe('resolveRoute', () => {
  it('matches Home only exactly', () => {
    expect(resolveRoute('/')?.id).toBe('home');
    expect(resolveRoute('/nope')).toBeUndefined();
  });

  it('prefers the most specific entry', () => {
    expect(resolveRoute('/ca-portal/dashboard')?.id).toBe('ca-dashboard');
    expect(resolveRoute('/ca-portal/dashboard/salary')?.id).toBe('ca-my-salary');
    expect(resolveRoute('/ca-portal/fan-analytics')?.id).toBe('ca-fan-analytics');
    expect(resolveRoute('/ca-portal/fan-analytics/abc123')?.id).toBe('ca-fan-analytics-fan');
    expect(resolveRoute('/applications/apps-prompt-library/claude/42')?.id).toBe('apps-prompt-library-llm');
  });

  it('ignores trailing slashes, queries and hashes', () => {
    expect(resolveRoute('/applications/apps-tasks/?task=1#x')?.id).toBe('tasks');
  });

  it('does not match a sibling that shares a prefix', () => {
    // "/ca-portal/admin" must not swallow "/ca-portal/administrators".
    expect(resolveRoute('/ca-portal/administrators')).toBeUndefined();
  });

  it('leaves auth and onboarding outside the frame', () => {
    expect(resolveRoute('/auth/callback')).toBeUndefined();
    expect(resolveRoute('/onboarding/terms')).toBeUndefined();
  });
});

describe('gates and visibility', () => {
  it('carries both shell-version gates (F7)', () => {
    expect(getRoute('apps-gologin')).toMatchObject({ minShellVersion: '0.12.0', opensWindow: 'gologin', match: '/gologin' });
    expect(getRoute('apps-snipping-tool')!.minShellVersion).toBe(SNIPPING_TOOL_MIN_APP_VERSION);
  });

  it('hides Password Manager but keeps it routable (Q-10)', () => {
    expect(getRoute('apps-password-manager')!.hidden).toBe(true);
    expect(SIDEBAR_ROUTES.some(r => r.id === 'apps-password-manager')).toBe(false);
    expect(GO_TO_ROUTES.some(r => r.id === 'apps-password-manager')).toBe(false);
    expect(resolveRoute('/applications/password-manager')?.id).toBe('apps-password-manager');
  });

  it('lists Settings in Go to but not the sidebar', () => {
    expect(GO_TO_ROUTES.some(r => r.id === 'settings')).toBe(true);
    expect(SIDEBAR_ROUTES.some(r => r.id === 'settings')).toBe(false);
  });

  it('keeps sidebar order: Home, universal pages, then teamspaces', () => {
    const ids = SIDEBAR_ROUTES.map(r => r.id);
    expect(ids.slice(0, 3)).toEqual(['home', 'resources', 'tasks']);
  });
});

describe('canOpenRoute', () => {
  const resources = getRoute('resources')!;
  const tasks = getRoute('tasks')!;
  const dash = getRoute('ca-dashboard')!;
  const salary = getRoute('ca-my-salary')!;

  it('opens always-pages for everyone', () => {
    expect(canOpenRoute(getRoute('home')!, { permittedPageIds: [], freelancer: true })).toBe(true);
    expect(canOpenRoute(getRoute('settings')!, { permittedPageIds: [], freelancer: false })).toBe(true);
  });

  it('refuses employees-only universal pages to freelancers', () => {
    expect(canOpenRoute(resources, { permittedPageIds: [], freelancer: true })).toBe(false);
    expect(canOpenRoute(resources, { permittedPageIds: [], freelancer: false })).toBe(true);
    expect(canOpenRoute(tasks, { permittedPageIds: [], freelancer: true })).toBe(true);
  });

  it('gates portal pages and their records on the page grant', () => {
    expect(canOpenRoute(dash, { permittedPageIds: ['ca-dashboard'], freelancer: false })).toBe(true);
    expect(canOpenRoute(salary, { permittedPageIds: ['ca-dashboard'], freelancer: false })).toBe(true);
    expect(canOpenRoute(salary, { permittedPageIds: ['ca-admin'], freelancer: false })).toBe(false);
  });
});
