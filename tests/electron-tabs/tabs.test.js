const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createTabs, DEFAULT_TITLE } = require('../../electron/tabs.js');

function setup({ canAddTab = true } = {}) {
  const log = { created: [], shown: [], destroyed: [], home: [], changed: 0 };
  const tabs = createTabs({
    effects: {
      create: (tab, p) => log.created.push([tab.id, p]),
      show: (tab) => log.shown.push(tab.id),
      destroy: (tab) => log.destroyed.push(tab.id),
      goHome: (tab) => log.home.push(tab.id),
      canAddTab: () => canAddTab,
      changed: () => { log.changed += 1; },
    },
  });
  const first = tabs.start();
  return { tabs, log, first };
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

test('closing the last tab goes Home and keeps it', () => {
  const { tabs, log, first } = setup();
  tabs.close(first.id);
  assert.deepEqual(log.home, [first.id]);
  assert.equal(tabs.count(), 1);
});

test('nothing closes at sign-in or during onboarding', () => {
  const { tabs, log, first } = setup();
  tabs.setMode(first.id, { signedIn: false });
  tabs.close(first.id);
  tabs.setMode(first.id, { signedIn: true, onboarding: true });
  tabs.close(first.id);
  assert.deepEqual(log.home, []);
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
  assert.deepEqual(tabs.open({ pageId: 'd', path: '/d' }), { handled: false }); // full
  const third = tabs.active();
  tabs.activate(second.id);
  tabs.close(second.id);
  assert.equal(tabs.active(), third);
  tabs.close(third.id);
  assert.equal(tabs.active(), first);
  assert.deepEqual(log.destroyed, [second.id, third.id]);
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
