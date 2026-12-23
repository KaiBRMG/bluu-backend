// electron/tabs.js
//
// The main window's tabs, as plain state: which exist, which is showing, and
// what opening or closing one does. No Electron in here (like broker.js), so
// the rules run under `node --test`; main.js supplies the views as `effects`.
//
// One tab is allowed until a page asks for more (`setMode({ maxTabs })`), so
// allowing a second is a web change and not another desktop release. See
// documentation/electron.md "The embed bar".

const DEFAULT_TITLE = 'Bluu Backend';
const TAB_LIMIT = 50; // a bound on a number a page sends, not a product limit

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/**
 * @param effects.create(tab, path, { splash }) make its page, load `path` (null = Home), behind the
 *                                  splash if asked, and return what `tab.page` should hold
 * @param effects.show(tab, previous) put its page in front of the one showing before, if any
 * @param effects.go(tab, path)     move a tab's page to `path`, in place
 * @param effects.destroy(tab)
 * @param effects.pathOf(tab)        the app path its page is on, or null
 * @param effects.isBusy(tab)        true while closing it would lose something (a dialog is open)
 * @param effects.canAddTab()        false while a second page would run a second time tracker
 * @param effects.changed()          something the bar draws has changed
 */
function createTabs({ effects }) {
  let tabs = [];
  let activeId = null;
  let nextId = 1;
  let uses = 0; // counts up; a tab's `used` is where it stood when last in front
  let maxTabs = 1;
  let limitGiven = false; // whether a page has said how many
  // `full` until a page says otherwise: a web version that never reports still
  // gets a working bar.
  let mode = 'full'; // 'full' | 'onboarding' | 'login'
  // Last run's tabs, until a page allows more than one: { list, front }.
  let waiting = null;

  const find = (id) => tabs.find(tab => tab.id === id) || null;
  const active = () => find(activeId);
  // The window always has a page, so a single tab cannot be closed.
  const canClose = () => mode === 'full' && tabs.length > 1;
  // At the limit a new tab takes the place of an old one, so being full is no obstacle.
  const canAdd = () => mode === 'full' && maxTabs > 1 && !!effects.canAddTab();

  const makeTab = ({ path = null, pageId = null, title = DEFAULT_TITLE } = {}) => (
    { id: nextId++, pageId, parentId: null, title, path, page: null, used: 0 }
  );

  function add(entry, options) {
    const tab = makeTab(entry);
    tabs.push(tab);
    activate(tab.id, options);
    return tab;
  }

  /** A tab's page is made when it is first shown, so restored tabs cost nothing until then. */
  function activate(id, { splash = false } = {}) {
    const tab = find(id);
    if (!tab) return false;
    tab.page ??= effects.create(tab, tab.path, { splash });
    const previous = active();
    if (previous) previous.used = ++uses; // it was in use until now
    tab.used = ++uses;
    activeId = id;
    effects.show(tab, previous);
    effects.changed();
    return true;
  }

  function remove(tab) {
    const index = tabs.indexOf(tab);
    if (tab.id === activeId) activate((tabs[index + 1] || tabs[index - 1]).id);
    tabs = tabs.filter(other => other !== tab);
    if (tab.page) effects.destroy(tab);
    effects.changed();
  }

  /** Closes the tabs longest out of use until one more fits. The one showing always stays. */
  function makeRoom() {
    while (tabs.length >= maxTabs) {
      const others = tabs.filter(tab => tab.id !== activeId);
      const idle = others.filter(tab => !tab.page || !effects.isBusy(tab));
      remove((idle.length ? idle : others).reduce((oldest, tab) => (tab.used < oldest.used ? tab : oldest)));
    }
  }

  /** Puts last run's other tabs back around the one that opened at launch. */
  function restore() {
    if (!waiting || !canAdd()) return;
    const { list, front } = waiting;
    waiting = null;
    const [first] = tabs;
    let room = maxTabs - 1;
    tabs = list.flatMap((entry, index) => {
      if (index === front) return [first];
      // The first tab may have moved to a page that is also in the list.
      if (entry.pageId === first.pageId || room < 1) return [];
      room -= 1;
      return [makeTab(entry)];
    });
    effects.changed();
  }

  return {
    active,
    list: () => tabs.slice(),
    count: () => tabs.length,
    mode: () => mode,
    canAdd,
    canClose,
    activate: (id) => activate(id),
    restore,

    /** `saved` is an earlier `snapshot()`, its paths already validated by main. */
    start(saved) {
      const pageIds = new Set();
      const list = (saved?.tabs || []).flatMap((entry) => {
        const pageId = cleanText(entry?.pageId, 64);
        if (!pageId || !entry.path || pageIds.has(pageId)) return [];
        pageIds.add(pageId);
        return [{ pageId, path: entry.path, title: cleanText(entry.title, 80) || DEFAULT_TITLE }];
      }).slice(0, TAB_LIMIT);
      const front = Math.max(0, list.findIndex(entry => entry.pageId === saved?.active));
      if (list.length) waiting = { list, front };
      return add(list[front], { splash: true });
    },

    /**
     * What to reopen next time: `{ tabs, active }`, null for nothing, or
     * undefined while no page has said (keep what is already saved).
     */
    snapshot() {
      if (mode === 'login') return null;
      if (mode !== 'full' || !limitGiven) return undefined;
      if (maxTabs < 2) return null;
      const live = (tab) => {
        tab.path = (tab.page && effects.pathOf(tab)) || tab.path;
        return { pageId: tab.pageId, title: tab.title, path: tab.path };
      };
      const list = waiting
        ? waiting.list.map((entry, index) => (index === waiting.front ? live(tabs[0]) : entry))
        : tabs.map(live);
      return { tabs: list.filter(entry => entry.pageId && entry.path), active: active().pageId };
    },

    /**
     * A sidebar click: switch to the page's tab, or open one. `path` is already
     * validated by main. `handled: false` = the page navigates itself, as it
     * does on a shell with no bar. `exact` = the address matters and not only the
     * page (a notification about one request), so an open tab moves to it.
     */
    open({ pageId, path, exact }) {
      const id = cleanText(pageId, 64);
      if (!id || maxTabs < 2) return { handled: false };
      restore();
      const existing = tabs.find(tab => tab.pageId === id);
      if (existing) {
        if (exact === true && existing.page) effects.go(existing, path);
        else if (exact === true) existing.path = path;
        return { handled: activate(existing.id) };
      }
      if (!canAdd()) return { handled: false };
      makeRoom();
      add({ path, pageId: id });
      return { handled: true };
    },

    close(id) {
      const tab = find(id);
      if (tab && canClose()) remove(tab);
    },

    report(id, page) {
      const tab = find(id);
      if (!tab || !page) return;
      tab.pageId = cleanText(page.pageId, 64) || null;
      // A record page (one fan) has no sidebar row: its parent's is highlighted.
      tab.parentId = cleanText(page.parentId, 64) || null;
      tab.title = cleanText(page.title, 80) || DEFAULT_TITLE;
      effects.changed();
    },

    /** What tab `id` says about the person. Returns true when sign-in changed. */
    setMode(id, { signedIn, onboarding, maxTabs: max } = {}) {
      const tab = find(id);
      if (!tab) return false;
      const before = mode;
      mode = !signedIn ? 'login' : onboarding ? 'onboarding' : 'full';
      if (Number.isInteger(max)) {
        maxTabs = Math.min(Math.max(max, 1), TAB_LIMIT);
        limitGiven = true;
        if (maxTabs < 2) waiting = null;
      }
      if (mode === 'login') {
        // Signing out signs every tab out: keep the one that said so. The next
        // person must not get this one's pages back either.
        waiting = null;
        activate(tab.id);
        for (const other of tabs.slice()) if (other !== tab) remove(other);
        tab.pageId = null;
        tab.parentId = null;
        tab.path = null;
        tab.title = DEFAULT_TITLE;
      }
      if (mode !== before) effects.changed();
      restore();
      return (before === 'login') !== (mode === 'login');
    },
  };
}

module.exports = { cleanText, createTabs, DEFAULT_TITLE };
