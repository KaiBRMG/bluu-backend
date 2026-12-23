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
 * @param effects.create(tab, path)  make its page, load `path` (null = the splash, then Home) and
 *                                  return what `tab.page` should hold
 * @param effects.show(tab, previous) put its page in front of the one showing before, if any
 * @param effects.destroy(tab)
 * @param effects.goHome(tab)        what closing the last tab does
 * @param effects.canAddTab()        false while a second page would run a second time tracker
 * @param effects.changed()          something the bar draws has changed
 */
function createTabs({ effects }) {
  let tabs = [];
  let activeId = null;
  let nextId = 1;
  let maxTabs = 1;
  // `full` until a page says otherwise: a web version that never reports still
  // gets a working bar.
  let mode = 'full'; // 'full' | 'onboarding' | 'login'

  const find = (id) => tabs.find(tab => tab.id === id) || null;
  const active = () => find(activeId);
  const canClose = () => mode === 'full';
  const canAdd = () => mode === 'full' && tabs.length < maxTabs && !!effects.canAddTab();

  function add(path, pageId) {
    const tab = { id: nextId++, pageId: pageId || null, title: DEFAULT_TITLE };
    tabs.push(tab);
    tab.page = effects.create(tab, path);
    activate(tab.id);
    return tab;
  }

  function activate(id) {
    const tab = find(id);
    if (!tab) return false;
    const previous = active();
    activeId = id;
    effects.show(tab, previous);
    effects.changed();
    return true;
  }

  function remove(tab) {
    const index = tabs.indexOf(tab);
    if (tab.id === activeId) activate((tabs[index + 1] || tabs[index - 1]).id);
    tabs = tabs.filter(other => other !== tab);
    effects.destroy(tab);
    effects.changed();
  }

  return {
    active,
    list: () => tabs.slice(),
    count: () => tabs.length,
    mode: () => mode,
    canAdd,
    canClose,
    activate,

    start: () => add(null, null),

    /**
     * A sidebar click: switch to the page's tab, or open one. `path` is already
     * validated by main. `handled: false` = the page navigates itself, as it
     * does on a shell with no bar.
     */
    open({ pageId, path }) {
      const id = cleanText(pageId, 64);
      if (!id || maxTabs < 2) return { handled: false };
      const existing = tabs.find(tab => tab.pageId === id);
      if (existing) return { handled: activate(existing.id) };
      if (!canAdd()) return { handled: false };
      add(path, id);
      return { handled: true };
    },

    /** The last tab is never removed: the window always has a page. */
    close(id) {
      const tab = find(id);
      if (!tab || !canClose()) return;
      if (tabs.length === 1) effects.goHome(tab);
      else remove(tab);
    },

    report(id, page) {
      const tab = find(id);
      if (!tab || !page) return;
      tab.pageId = cleanText(page.pageId, 64) || null;
      tab.title = cleanText(page.title, 80) || DEFAULT_TITLE;
      effects.changed();
    },

    /** What tab `id` says about the person. Returns true when sign-in changed. */
    setMode(id, { signedIn, onboarding, maxTabs: max } = {}) {
      const tab = find(id);
      if (!tab) return false;
      const before = mode;
      mode = !signedIn ? 'login' : onboarding ? 'onboarding' : 'full';
      if (Number.isInteger(max)) maxTabs = Math.min(Math.max(max, 1), TAB_LIMIT);
      if (mode === 'login') {
        // Signing out signs every tab out: keep the one that said so.
        activate(tab.id);
        for (const other of tabs.slice()) if (other !== tab) remove(other);
        tab.pageId = null;
        tab.title = DEFAULT_TITLE;
      }
      if (mode !== before) effects.changed();
      return (before === 'login') !== (mode === 'login');
    },
  };
}

module.exports = { createTabs, DEFAULT_TITLE };
