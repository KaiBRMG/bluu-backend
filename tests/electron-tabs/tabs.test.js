const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createTabs, DEFAULT_TITLE } = require('../../electron/tabs.js');

function setup({ canAddTab = true, saved } = {}) {
  const log = { created: [], shown: [], destroyed: [], went: [], changed: 0 };
  const shell = { canAddTab, busy: [] };
  const tabs = createTabs({
    effects: {
      create: (tab, p) => { log.created.push([tab.id, p]); return { path: p }; },
      show: (tab) => log.shown.push(tab.id),
      go: (tab, p) => log.went.push([tab.id, p]),
      destroy: (tab) => log.destroyed.push(tab.id),
      pathOf: (tab) => tab.page.path,
      isBusy: (tab) => shell.busy.includes(tab.pageId),
      canAddTab: () => shell.canAddTab,
      changed: () => { log.changed += 1; },
    },
  });
  const first = tabs.start(saved);
  return { tabs, log, first, shell };
}
const signedIn = { signedIn: true, onboarding: false };

test('starts on one tab, showing', () => {
  const { tabs, log, first } = setup();
  assert.deepEqual(log.created, [[first.id, null]]);
  assert.equal(tabs.active(), first);
  assert.equal(tabs.mode(), 'full');
});

test('with one tab allowed, a sidebar click is left to the page', () => {
  const { tabs, first } = setup();
  tabs.setMode(first.id, signedIn);
  tabs.report(first.id, { pageId: 'tasks', title: 'Tasks' });
  assert.deepEqual(tabs.open({ pageId: 'resources', path: '/r' }), { handled: false });
  assert.deepEqual(tabs.open({ pageId: 'tasks', path: '/t' }), { handled: false });
  assert.equal(tabs.canAdd(), false);
  assert.equal(tabs.count(), 1);
});

test('an exact address moves the tab that is already open', () => {
  const { tabs, log, first } = setup({ saved: { tabs: [{ pageId: 'home', title: 'Home', path: '/' }, { pageId: 'tasks', title: 'Tasks', path: '/tasks' }], active: 0 } });
  tabs.setMode(first.id, { ...signedIn, maxTabs: 5 });
  // Not shown yet, so it has no page to move: it opens there instead.
  tabs.open({ pageId: 'tasks', path: '/tasks?id=1', exact: true });
  assert.deepEqual(log.created.map(([, p]) => p), ['/', '/tasks?id=1']);
  assert.deepEqual(log.went, []);
  tabs.open({ pageId: 'tasks', path: '/tasks?id=2', exact: true });
  assert.deepEqual(log.went.map(([, p]) => p), ['/tasks?id=2']);
  tabs.open({ pageId: 'tasks', path: '/tasks' });
  assert.equal(log.went.length, 1, 'a sidebar click leaves it where it was');
  assert.equal(tabs.count(), 2);
});

test('a single tab cannot be closed', () => {
  const { tabs, log, first } = setup();
  tabs.setMode(first.id, { ...signedIn, maxTabs: 3 });
  assert.equal(tabs.canClose(), false);
  tabs.close(first.id);
  assert.equal(tabs.count(), 1);
  tabs.open({ pageId: 'tasks', path: '/t' });
  assert.equal(tabs.canClose(), true);
  tabs.close(first.id);
  assert.equal(tabs.canClose(), false);
  assert.deepEqual(log.destroyed, [first.id]);
});

test('nothing closes at sign-in or during onboarding', () => {
  const { tabs, log, first } = setup();
  tabs.setMode(first.id, { signedIn: false });
  tabs.close(first.id);
  tabs.setMode(first.id, { signedIn: true, onboarding: true });
  tabs.close(first.id);
  assert.deepEqual(log.destroyed, []);
});

test('several tabs: open, switch to one already open, close to the neighbour', () => {
  const { tabs, log, first } = setup();
  tabs.setMode(first.id, { ...signedIn, maxTabs: 3 });
  tabs.report(first.id, { pageId: 'home', title: 'Home' });
  assert.deepEqual(tabs.open({ pageId: 'tasks', path: '/t' }), { handled: true });
  const second = tabs.active();
  assert.notEqual(second.id, first.id);
  assert.deepEqual(tabs.open({ pageId: 'home', path: '/' }), { handled: true });
  assert.equal(tabs.active(), first);
  assert.equal(tabs.count(), 2);
  tabs.open({ pageId: 'c', path: '/c' });
  const third = tabs.active();
  tabs.activate(second.id);
  tabs.close(second.id);
  assert.equal(tabs.active(), third);
  tabs.close(third.id);
  assert.equal(tabs.active(), first);
  assert.deepEqual(log.destroyed, [second.id, third.id]);
});

test('Cmd/Ctrl+click opens a page again, and a plain click then stays or goes to the last used', () => {
  const { tabs, first } = setup();
  tabs.setMode(first.id, { ...signedIn, maxTabs: 4 });
  tabs.report(first.id, { pageId: 'home', title: 'Home' });
  tabs.open({ pageId: 'tasks', path: '/t' });
  const a = tabs.active();
  assert.deepEqual(tabs.open({ pageId: 'tasks', path: '/t', newTab: true }), { handled: true });
  const b = tabs.active();
  assert.notEqual(a, b);
  assert.deepEqual(pageIds(tabs), ['home', 'tasks', 'tasks']);
  tabs.open({ pageId: 'tasks', path: '/t' });
  assert.equal(tabs.active(), b);
  tabs.activate(a.id);
  tabs.open({ pageId: 'tasks', path: '/t' });
  assert.equal(tabs.active(), a);
  tabs.activate(b.id);
  tabs.activate(first.id);
  tabs.open({ pageId: 'tasks', path: '/t' });
  assert.equal(tabs.active(), b);
  assert.equal(tabs.count(), 3);
});

test('the same page open twice returns twice, on the one that was in front', () => {
  const twice = { active: 2, tabs: [{ pageId: 'home', title: 'Home', path: '/' }, { pageId: 'tasks', title: 'Tasks', path: '/t' }, { pageId: 'tasks', title: 'Tasks', path: '/t?view=mine' }] };
  const { tabs, log, first } = setup({ saved: twice });
  assert.deepEqual(log.created, [[first.id, '/t?view=mine']]);
  tabs.setMode(first.id, { ...signedIn, maxTabs: 5 });
  assert.deepEqual(pageIds(tabs), ['home', 'tasks', 'tasks']);
  assert.deepEqual(tabs.snapshot(), twice);
  // An entry that can no longer be opened does not shift which one is in front.
  const damaged = setup({ saved: { ...twice, tabs: [{ pageId: 'home' }, ...twice.tabs.slice(1)] } });
  assert.deepEqual(damaged.log.created.map(([, p]) => p), ['/t?view=mine']);
});

test('no second tab while it would run a second tracker', () => {
  const { tabs, first } = setup({ canAddTab: false });
  tabs.setMode(first.id, { ...signedIn, maxTabs: 3 });
  assert.deepEqual(tabs.open({ pageId: 'tasks', path: '/t' }), { handled: false });
  assert.equal(tabs.canAdd(), false);
});

test('signing out in one tab closes the others and forgets its page', () => {
  const { tabs, log, first } = setup();
  assert.equal(tabs.setMode(first.id, { ...signedIn, maxTabs: 3 }), false);
  tabs.report(first.id, { pageId: 'home', title: 'Home' });
  tabs.open({ pageId: 'tasks', path: '/t' });
  const second = tabs.active();
  assert.equal(tabs.setMode(first.id, { signedIn: false }), true);
  assert.deepEqual(tabs.list(), [first]);
  assert.equal(tabs.active(), first);
  assert.equal(first.title, DEFAULT_TITLE);
  assert.deepEqual(log.destroyed, [second.id]);
  assert.equal(tabs.setMode(first.id, signedIn), true);
});

test('what a page sends is bounded', () => {
  const { tabs, first } = setup();
  tabs.report(first.id, { pageId: { a: 1 }, title: `a\n${'x'.repeat(500)}` });
  assert.equal(first.pageId, null);
  assert.equal(first.title.length, 80);
  assert.ok(!first.title.includes('\n'));
  tabs.report(first.id, null);
  tabs.report(999, { title: 'no such tab' });
  tabs.setMode(first.id, { ...signedIn, maxTabs: 1e9 });
  for (let i = 0; i < 60; i += 1) tabs.open({ pageId: `p${i}`, path: '/' });
  assert.equal(tabs.count(), 50);
});

const saved = {
  active: 1,
  tabs: [
    { pageId: 'home', title: 'Home', path: '/' },
    { pageId: 'tasks', title: 'Tasks', path: '/t?view=mine' },
    { pageId: 'users', title: 'Users', path: '/u' },
  ],
};
const pageIds = (tabs) => tabs.list().map(tab => tab.pageId);

test('last run\'s tabs return in order, each loading when first shown', () => {
  const { tabs, log, first } = setup({ saved });
  assert.deepEqual(log.created, [[first.id, '/t?view=mine']]);
  assert.equal(tabs.count(), 1);
  tabs.setMode(first.id, signedIn); // has not said how many yet
  assert.equal(tabs.count(), 1);
  assert.equal(tabs.snapshot(), undefined); // so what is saved stays saved
  tabs.setMode(first.id, { ...signedIn, maxTabs: 5 });
  assert.deepEqual(pageIds(tabs), ['home', 'tasks', 'users']);
  assert.equal(tabs.active(), first);
  assert.equal(log.created.length, 1);
  assert.deepEqual(tabs.snapshot(), saved);
  tabs.close(tabs.list()[2].id); // never shown, so there is no page to destroy
  assert.deepEqual(log.destroyed, []);
  tabs.activate(tabs.list()[0].id);
  assert.deepEqual(log.created[1], [tabs.active().id, '/']);
  tabs.activate(first.id);
  tabs.activate(tabs.list()[0].id);
  assert.equal(log.created.length, 2);
});

test('they wait for the host, and nothing is lost meanwhile', () => {
  const { tabs, first, shell } = setup({ saved, canAddTab: false });
  tabs.setMode(first.id, { ...signedIn, maxTabs: 5 });
  assert.equal(tabs.count(), 1);
  assert.deepEqual(tabs.snapshot(), saved);
  shell.canAddTab = true;
  tabs.restore();
  assert.equal(tabs.count(), 3);
});

test('restoring neither duplicates a page nor passes the limit', () => {
  const { tabs, first } = setup({ saved });
  tabs.report(first.id, { pageId: 'users', title: 'Users' });
  tabs.setMode(first.id, { ...signedIn, maxTabs: 5 });
  assert.deepEqual(pageIds(tabs), ['home', 'users']);
  const small = setup({ saved });
  small.tabs.setMode(small.first.id, { ...signedIn, maxTabs: 2 });
  assert.deepEqual(pageIds(small.tabs), ['home', 'tasks']);
});

test('nothing is kept with one tab allowed, or after signing out', () => {
  const one = setup({ saved });
  one.tabs.setMode(one.first.id, { ...signedIn, maxTabs: 1 });
  assert.equal(one.tabs.snapshot(), null);
  const out = setup({ saved });
  out.tabs.setMode(out.first.id, { signedIn: false });
  assert.equal(out.tabs.snapshot(), null);
  out.tabs.setMode(out.first.id, { ...signedIn, maxTabs: 5 });
  assert.equal(out.tabs.count(), 1);
});

test('a damaged saved list starts on Home', () => {
  for (const bad of [null, {}, { tabs: [null, { pageId: 1, path: '/x' }, { pageId: 'a' }] }]) {
    const { tabs, log } = setup({ saved: bad });
    assert.deepEqual(log.created.map(([, p]) => p), [null]);
    assert.equal(tabs.count(), 1);
  }
});

test("the shell's theme is the web app's dark theme, exactly", () => {
  const root = path.join(__dirname, '../..');
  const dark = (file) => {
    const css = fs.readFileSync(path.join(root, file), 'utf8');
    const block = css.slice(css.indexOf('[data-theme="dark"] {'));
    return block.slice(0, block.indexOf('\n  }')).match(/--[\w-]+:[^;]+;/g);
  };
  assert.ok(dark('src/app/globals.css').length > 30);
  assert.deepEqual(dark('electron/shell-theme.css'), dark('src/app/globals.css'));
});

// Chromium keeps a page's drag area after the view moves on to the app, so every
// click there would try to move the window instead. Only the bar moves it.
test('a screen shown in a tab has no window drag area', () => {
  for (const file of ['electron/loading.html', 'electron/page-spinner.html', 'electron/offline.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), /app-region/, file);
  }
});

test('at the limit a new tab replaces the one longest out of use', () => {
  const { tabs, log, first, shell } = setup();
  tabs.setMode(first.id, { ...signedIn, maxTabs: 3 });
  tabs.report(first.id, { pageId: 'home', title: 'Home' });
  const open = (id) => { assert.deepEqual(tabs.open({ pageId: id, path: `/${id}` }), { handled: true }); return pageIds(tabs); };
  open('a');
  assert.deepEqual(open('b'), ['home', 'a', 'b']);
  assert.equal(tabs.canAdd(), true); // so the bar keeps its +
  open('home'); // used again, which leaves `a` the oldest
  assert.equal(log.destroyed.length, 0);
  assert.deepEqual(open('c'), ['home', 'b', 'c']);
  assert.equal(log.destroyed.length, 1);
  shell.busy = ['b']; // a dialog is open in the oldest
  assert.deepEqual(open('d'), ['b', 'c', 'd']);
  shell.busy = ['b', 'c'];
  assert.deepEqual(open('e'), ['c', 'd', 'e']); // every other one is busy: the oldest goes
});

test('restored tabs never opened are replaced first, without a page to destroy', () => {
  const { tabs, log, first } = setup({ saved });
  tabs.setMode(first.id, { ...signedIn, maxTabs: 3 });
  tabs.open({ pageId: 'new', path: '/new' });
  assert.deepEqual(pageIds(tabs), ['tasks', 'users', 'new']);
  assert.deepEqual(log.destroyed, []);
});
