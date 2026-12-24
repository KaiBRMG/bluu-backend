const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createSidebar, cleanIcon, cleanList, ACK_MS, WAIT_MS } = require('../../electron/sidebar.js');

const cleanPath = (raw) => (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : null);
const row = (id, extra) => ({ id, name: id, fullName: `CA Portal · ${id}`, icon: null, path: `/${id}`, ...extra });
const list = {
  top: [row('home')],
  groups: [{ id: 'apps', name: 'Apps', icon: null, rows: [row('tasks'), row('gologin', { path: '/gologin', ownWindow: true })] }],
  menu: [{ id: 'settings', label: 'Settings', path: '/settings' }, { id: 'signout', label: 'Sign out' }],
  user: { name: 'A B', groupName: 'Admin', initials: 'AB', colour: '#64B5F6', photo: null },
};

function setup({ saved, tabs = false } = {}) {
  const log = { sent: [], loaded: [], reloaded: [], shown: 0, changed: 0, opened: [] };
  const shell = { active: 1 };
  const sidebar = createSidebar({
    saved,
    effects: {
      cleanPath,
      activeTab: () => shell.active,
      openTab: (r, newTab) => { if (tabs) log.opened.push(r.id); log.newTab = newTab; return tabs; },
      send: (tab, msg) => log.sent.push([tab, msg.id]),
      load: (tab, path) => log.loaded.push([tab, path]),
      reload: (tab) => log.reloaded.push(tab),
      changed: () => { log.changed += 1; },
      shown: () => { log.shown += 1; },
    },
  });
  return { sidebar, log, shell };
}
function running(options) {
  const s = setup(options);
  s.sidebar.hello(1);
  s.sidebar.update(1, { enabled: true, list, layout: { collapsed: true, open: { apps: false } } });
  return s;
}

test('off until a page turns it on, and pages are told', () => {
  const { sidebar, log } = setup();
  assert.equal(sidebar.hello(1), false);
  sidebar.update(1, { enabled: true, list });
  assert.equal(sidebar.isOn(), true);
  assert.equal(log.shown, 1);
  sidebar.update(1, { enabled: false });
  assert.equal(sidebar.isOn(), false);
  assert.equal(sidebar.list(), null);
  assert.equal(log.shown, 2);
});

test('it stays hidden until a page says the app has started, then through reloads', () => {
  const { sidebar, log } = setup({ saved: { on: true, layout: { collapsed: false, open: {} } } });
  assert.equal(sidebar.hello(1), true); // the page still leaves room for it
  sidebar.update(1, { enabled: true, list });
  assert.equal(sidebar.isVisible(), false);
  const before = log.changed;
  sidebar.reveal();
  assert.equal(sidebar.isVisible(), true);
  assert.equal(log.changed, before + 1);
  sidebar.gone(1);
  sidebar.reveal();
  assert.equal(sidebar.isVisible(), true);
  assert.equal(log.changed, before + 1);
});

test("a person's own layout is taken over once, then the shell's is kept", () => {
  const { sidebar } = running();
  assert.deepEqual(sidebar.layout(), { collapsed: true, open: { apps: false } });
  sidebar.toggle();
  sidebar.update(1, { enabled: true, list, layout: { collapsed: true, open: {} } });
  assert.deepEqual(sidebar.layout(), { collapsed: false, open: { apps: false } });
  const next = setup({ saved: JSON.parse(JSON.stringify(sidebar.saved())) });
  assert.equal(next.sidebar.hello(1), true);
  assert.deepEqual(next.sidebar.layout(), { collapsed: false, open: {} });
});

test('every start-up begins with the teamspaces collapsed', () => {
  const { sidebar } = running();
  sidebar.setGroup('apps', true);
  assert.deepEqual(sidebar.saved().layout, { collapsed: true });
  // A file from before they stopped being saved.
  const older = setup({ saved: { on: true, layout: { collapsed: false, open: { apps: true } } } });
  assert.deepEqual(older.sidebar.layout(), { collapsed: false, open: {} });
});

test('opening a teamspace closes the one that was open', () => {
  const { sidebar } = setup();
  const group = (id) => ({ id, name: id, icon: [], rows: [] });
  sidebar.update(1, { enabled: true, list: { ...list, groups: [group('a'), group('b')] } });
  sidebar.setGroup('a', true);
  sidebar.setGroup('b', true);
  assert.deepEqual(sidebar.layout().open, { b: true });
  sidebar.setGroup('b', false);
  assert.deepEqual(sidebar.layout().open, { b: false });
});

test('opening a page closes its teamspace, also from Quick Access', () => {
  const { sidebar, log } = setup();
  sidebar.hello(1);
  sidebar.update(1, { enabled: true, list: { ...list, quick: [row('tasks')] } });
  assert.deepEqual(sidebar.list().quick.map(r => r.id), ['tasks']);
  sidebar.setGroup('apps', true);
  sidebar.open('home');
  assert.deepEqual(sidebar.layout().open, { apps: true });
  sidebar.open('tasks');
  assert.deepEqual(sidebar.layout().open, { apps: false });
  assert.equal(log.sent.at(-1)[1], 'tasks');
});

test('a Quick Access row keeps its teamspace, cleaned, and other rows have none', () => {
  const icon = { shapes: [['path', { d: 'M1 1' }]] };
  const { top, quick } = cleanList({
    ...list,
    quick: [
      row('a', { teamspace: { name: 'CA Portal', icon, extra: 1 } }),
      row('b', { teamspace: { name: 'SMM', icon: { shapes: [['script', {}]] } } }),
      row('c', { teamspace: { icon } }),
    ],
  }, cleanPath);
  assert.deepEqual(quick.map(r => r.teamspace), [{ name: 'CA Portal', icon }, { name: 'SMM', icon: null }, undefined]);
  assert.equal('teamspace' in top[0], false);
});

test('the list survives a reload', () => {
  const { sidebar } = running();
  sidebar.gone(1);
  assert.equal(sidebar.isOn(), true);
  assert.equal(sidebar.list().groups[0].rows.length, 2);
});

test('a menu item keeps its icon and warning colour, and nothing unknown', () => {
  const icon = { shapes: [['path', { d: 'M1 1' }]] };
  const { menu } = cleanList({ ...list, menu: [{ id: 'signout', label: 'Sign out', icon, danger: true, extra: 1 }, { label: 'No id' }] }, cleanPath);
  assert.deepEqual(menu, [{ id: 'signout', label: 'Sign out', icon, path: null, danger: true }]);
});

test('signing out wipes the list', () => {
  const { sidebar } = running();
  sidebar.signedOut();
  assert.equal(sidebar.list(), null);
  assert.equal(sidebar.hello(1), false);
  assert.equal(JSON.stringify(sidebar.saved()).includes('Tasks'), false);
});

test('an older page, which draws its own, turns this one off', () => {
  const { sidebar } = running();
  sidebar.gone(1);
  sidebar.framed(1);
  assert.equal(sidebar.isOn(), false);
  const known = running();
  known.sidebar.gone(1);
  known.sidebar.hello(1);
  known.sidebar.framed(1);
  assert.equal(known.sidebar.isOn(), true);
});

test('a click goes to the page, which answers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { sidebar, log } = running();
  sidebar.open('tasks');
  assert.deepEqual(log.sent, [[1, 'tasks']]);
  sidebar.answered(1);
  t.mock.timers.tick(ACK_MS * 2);
  assert.deepEqual(log.loaded, []);
});

test('a stuck page is replaced by the one asked for', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { sidebar, log } = running();
  sidebar.open('tasks');
  t.mock.timers.tick(ACK_MS);
  assert.deepEqual(log.loaded, [[1, '/tasks']]);
});

test('a click during a reload loads the address', () => {
  const { sidebar, log } = running();
  sidebar.gone(1);
  sidebar.open('tasks');
  assert.deepEqual(log.sent, []);
  assert.deepEqual(log.loaded, [[1, '/tasks']]);
});

test('a page about to be replaced is not asked', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { sidebar, log } = running();
  sidebar.loading(1, true);
  sidebar.open('tasks');
  assert.deepEqual([log.sent, log.loaded], [[], [[1, '/tasks']]]);
  // It was only a download: the page is still there, and gets what was held.
  sidebar.command('signout');
  assert.deepEqual(log.sent, []);
  sidebar.loading(1, false);
  assert.deepEqual(log.sent, [[1, 'signout']]);
});

test('signing out waits for a page that can clock out first', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { sidebar, log } = running();
  sidebar.gone(1);
  sidebar.command('signout');
  assert.deepEqual([log.sent, log.loaded], [[], []]);
  sidebar.update(1, { enabled: true, list });
  assert.deepEqual(log.sent, [[1, 'signout']]);
  // It is given once: a later update from the same page must not repeat it.
  sidebar.update(1, { enabled: true, list });
  assert.equal(log.sent.length, 1);
  sidebar.answered(1);

  sidebar.gone(1);
  sidebar.command('signout');
  t.mock.timers.tick(WAIT_MS + 1);
  sidebar.update(1, { enabled: true, list });
  assert.equal(log.sent.length, 1, 'too old to act on');
});

test('a stuck page is reloaded before it signs out', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { sidebar, log } = running();
  sidebar.command('signout');
  t.mock.timers.tick(ACK_MS);
  assert.deepEqual(log.reloaded, [1]);
  sidebar.gone(1);
  sidebar.update(1, { enabled: true, list });
  assert.deepEqual(log.sent, [[1, 'signout'], [1, 'signout']]);
});

test('GoLogin is always left to the page, for its access check', () => {
  const { sidebar, log } = running({ tabs: true });
  sidebar.open('gologin');
  assert.deepEqual(log.sent, [[1, 'gologin']]);
  sidebar.open('tasks');
  assert.deepEqual(log.opened, ['tasks']);
  assert.equal(log.sent.length, 1);
  sidebar.gone(1);
  sidebar.open('gologin');
  assert.deepEqual(log.loaded, []);
});

test('an unchanged list is not drawn again, and an address can be given to a tab', () => {
  const { sidebar, log } = running();
  const before = sidebar.list();
  sidebar.update(1, { enabled: true, list: JSON.parse(JSON.stringify(list)) });
  assert.equal(sidebar.list(), before);
  sidebar.go(1, '/tasks?id=1');
  sidebar.gone(1);
  sidebar.go(1, '/tasks?id=2');
  assert.deepEqual(log.loaded, [[1, '/tasks?id=2']]);
});

test('a dialog blocks clicks, and a reload frees them', () => {
  const { sidebar, log, shell } = running();
  sidebar.cover(1, true);
  sidebar.open('tasks');
  sidebar.command('settings');
  assert.deepEqual(log.sent, []);
  assert.equal(sidebar.isCovered(), true);
  shell.active = 2;
  assert.equal(sidebar.isCovered(), false, "another tab's dialog is not in the way");
  shell.active = 1;
  sidebar.gone(1);
  assert.equal(sidebar.isCovered(), false);
});

test('Cmd/Ctrl+click asks for a new tab', () => {
  const { sidebar, log } = running({ tabs: true });
  sidebar.open('tasks');
  assert.equal(log.newTab, false);
  sidebar.open('tasks', true);
  assert.equal(log.newTab, true);
  assert.deepEqual(log.opened, ['tasks', 'tasks']);
});

test('nothing unknown can be opened', () => {
  const { sidebar, log } = running();
  sidebar.open('elsewhere');
  sidebar.command('elsewhere');
  sidebar.setGroup('elsewhere', false);
  assert.deepEqual(log.sent, []);
  assert.deepEqual(sidebar.layout().open, { apps: false });
});

test('only plain shapes and pictures pass as icons', () => {
  const shapes = [['path', { d: 'M3 10a2 2 0 0 1 .709-1.528l7-6' }], ['circle', { cx: 12, cy: '12', r: '3' }]];
  assert.deepEqual(cleanIcon({ shapes }).shapes[1], ['circle', { cx: '12', cy: '12', r: '3' }]);
  assert.ok(cleanIcon({ image: 'data:image/png;base64,AAAA' }));
  for (const bad of [
    null, {}, { shapes: 'x' },
    { shapes: [['script', {}]] },
    { shapes: [['path', { onload: 'x' }]] },
    { shapes: [['path', { d: 'url(javascript:1)' }]] },
    { image: 'https://example.com/a.png' },
    { image: 'data:text/html;base64,AAAA' },
  ]) assert.equal(cleanIcon(bad), null);
});

test('a damaged list is refused, and a bad row dropped', () => {
  assert.equal(cleanList({ top: [] }, cleanPath), null);
  const cleaned = cleanList({ ...list, top: [null, { id: 'a' }, row('b', { path: 'https://evil.example/' })] }, cleanPath);
  assert.deepEqual(cleaned.top.map(r => [r.id, r.path]), [['b', null]]);
  assert.equal(cleanList({ ...list, user: { photo: 'file:///etc/passwd' } }, cleanPath).user.photo, null);
});

const root = path.join(__dirname, '../..');

test("the shell's logos are the web app's", () => {
  for (const file of ['bluu_long.svg', 'bluu_uu.svg']) {
    assert.ok(fs.readFileSync(path.join(root, 'electron/public/logo', file))
      .equals(fs.readFileSync(path.join(root, 'src/public/logo', file))), file);
  }
});

test("the update window's mark is the sign-in page's", () => {
  const paths = (file) => fs.readFileSync(path.join(root, file), 'utf8').match(/ d="[^"]+"/g);
  assert.deepEqual(paths('electron/update-window.html'), paths('src/components/brand/BluuMark.tsx'));
});

// A file missing from `build.files` works on this machine and is absent from the release.
test('everything the shell pages load is packaged', () => {
  const electron = path.join(root, 'electron');
  const { build } = JSON.parse(fs.readFileSync(path.join(electron, 'package.json'), 'utf8'));
  const packaged = (file) => build.files.some(entry => entry === file
    || (entry.includes('*') && new RegExp(`^${entry.replace(/[.]/g, '\\.').replace(/\*/g, '[^/]*')}$`).test(file)));
  for (const page of ['shell-bar', 'shell-sidebar', 'update-window', 'page-spinner']) {
    const read = (file) => fs.readFileSync(path.join(electron, file), 'utf8');
    const files = [`${page}.html`, ...(page === 'page-spinner' ? [] : [`${page}-preload.js`]),
      ...[...read(`${page}.html`).matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]),
      ...[...read(`${page}.css`).matchAll(/url\("([^"]+)"\)/g)].map(m => m[1])];
    for (const file of files) {
      assert.ok(fs.existsSync(path.join(electron, file)), `${file} exists`);
      assert.ok(packaged(file), `${file} is in build.files`);
    }
  }
  for (const file of ['tabs.js', 'sidebar.js', 'broker.js']) assert.ok(packaged(file), file);
});
