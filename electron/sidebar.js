// electron/sidebar.js
//
// The shell's sidebar, as plain state: what it lists, whether it shows, and how
// a click reaches the page. No Electron in here (like tabs.js), so the rules run
// under `node --test`; main.js supplies the view and the pages as `effects`.
//
// The page decides what is listed and does the opening; the shell only draws and
// passes clicks on. So a new page, or a changed permission, needs no desktop
// release. See documentation/electron.md "The shell's sidebar".

const { cleanText } = require('./tabs');

const ACK_MS = 4000; // a page that has not answered a click by then is stuck
const WAIT_MS = 30000; // a command older than this no longer means what it did
const MAX_ROWS = 100;
const MAX_IMAGE = 64 * 1024;

const SHAPES = new Set(['path', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'rect']);
const NUMBER = /^-?[\d.]{1,12}$/;
const SHAPE_ATTRIBUTES = {
  d: /^[\d\s.,+\-eEMmLlHhVvCcSsQqTtAaZz]{1,4000}$/,
  fill: /^(?:none|currentColor)$/,
  points: /^[\d\s.,+\-eE]{1,2000}$/,
  ...Object.fromEntries(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height']
    .map(name => [name, NUMBER])),
};
const IMAGE = /^data:image\/(?:png|webp|svg\+xml);base64,[A-Za-z0-9+/]+=*$/;
const COLOUR = /^#[0-9a-fA-F]{6}$/;

const text = (value, max = 80) => cleanText(value, max);

/** An icon is `{ image }`, a data URL, or `{ shapes: [[tag, attributes]] }`. Anything else is no icon. */
function cleanIcon(icon) {
  if (typeof icon?.image === 'string') {
    return icon.image.length <= MAX_IMAGE && IMAGE.test(icon.image) ? { image: icon.image } : null;
  }
  if (!Array.isArray(icon?.shapes) || icon.shapes.length > 40) return null;
  const shapes = [];
  for (const shape of icon.shapes) {
    if (!Array.isArray(shape) || !SHAPES.has(shape[0])) return null;
    const attributes = {};
    for (const [name, value] of Object.entries(shape[1] || {})) {
      if (!Object.hasOwn(SHAPE_ATTRIBUTES, name) || !SHAPE_ATTRIBUTES[name].test(String(value))) return null;
      attributes[name] = String(value);
    }
    shapes.push([shape[0], attributes]);
  }
  return { shapes };
}

function cleanPhoto(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.href.length <= 4096 ? url.href : null;
  } catch {
    return null;
  }
}

/** What a page sent, reduced to what may be drawn and opened. Null when it is unusable. */
function cleanList(raw, cleanPath) {
  if (!Array.isArray(raw?.top) || !Array.isArray(raw?.groups) || !Array.isArray(raw?.menu)) return null;
  let room = MAX_ROWS;
  const rows = (list) => (Array.isArray(list) ? list : []).flatMap((row) => {
    const id = text(row?.id, 64);
    const name = text(row?.name);
    if (!id || !name || room < 1) return [];
    room -= 1;
    const teamspace = text(row.teamspace?.name, 24);
    return [{
      id,
      name,
      fullName: text(row.fullName, 120) || name,
      icon: cleanIcon(row.icon),
      // No path = only the page can open it (GoLogin's own window).
      path: row.ownWindow === true ? null : cleanPath(row.path) || null,
      ownWindow: row.ownWindow === true,
      ...(teamspace && { teamspace: { name: teamspace, icon: cleanIcon(row.teamspace.icon) } }),
    }];
  });
  return {
    top: rows(raw.top),
    quick: rows(raw.quick), // Quick Access: also in a group, so an id can be listed twice
    groups: raw.groups.slice(0, 20).flatMap((group) => {
      const id = text(group?.id, 64);
      return id ? [{ id, name: text(group.name), icon: cleanIcon(group.icon), rows: rows(group.rows) }] : [];
    }),
    menu: raw.menu.slice(0, 10).flatMap((item) => {
      const id = text(item?.id, 64);
      const label = text(item?.label);
      return id && label
        ? [{ id, label, icon: cleanIcon(item.icon), path: cleanPath(item.path) || null, danger: item.danger === true }]
        : [];
    }),
    user: {
      name: text(raw.user?.name) || 'User',
      groupName: text(raw.user?.groupName),
      initials: text(raw.user?.initials, 4),
      colour: COLOUR.test(raw.user?.colour) ? raw.user.colour : '#64B5F6',
      photo: cleanPhoto(raw.user?.photo),
    },
  };
}

function cleanLayout(raw) {
  const open = {};
  for (const [id, value] of Object.entries(raw?.open || {}).slice(0, 50)) {
    if (text(id, 64) === id && typeof value === 'boolean') open[id] = value;
  }
  return { collapsed: raw?.collapsed === true, open };
}

/**
 * @param saved                     an earlier `saved()`, or null on the first run
 * @param effects.cleanPath(raw)    a path inside the app, or null
 * @param effects.activeTab()       the id of the tab in front, or null
 * @param effects.openTab(row, newTab) true when a tab took it (more than one tab allowed)
 * @param effects.send(tabId, msg)  give the page `{ id }` to open or do, or a `{ path }` to go to
 * @param effects.load(tabId, path) load an address into a tab without asking its page
 * @param effects.reload(tabId)
 * @param effects.changed()         something drawn, or the layout, has changed
 * @param effects.shown()           pages must start or stop drawing their own sidebar
 */
function createSidebar({ saved = null, effects }) {
  let on = saved?.on === true;
  // Null until a page has passed its own on. The open teamspaces are never saved: each start-up begins with all collapsed.
  let layout = saved?.layout ? cleanLayout({ collapsed: saved.layout.collapsed }) : null;
  let revealed = false; // nothing shows beside the start-up animation
  let list = null;
  const known = new Set(); // tabs whose page draws no sidebar while this one shows
  const ready = new Set(); // tabs whose page is listening for clicks
  const leaving = new Set(); // tabs whose page is about to be replaced: it answers, and then is gone
  const covered = new Set(); // tabs with a dialog open
  let waiting = null; // { tabId, message, at, timer }

  const settle = () => { clearTimeout(waiting?.timer); waiting = null; };

  const listens = (tabId) => ready.has(tabId) && !leaving.has(tabId);

  function setOn(next) {
    if (on === next) return;
    on = next;
    if (!on) list = null;
    effects.shown();
    effects.changed();
  }

  function give(tabId, message) {
    settle();
    waiting = { tabId, message, at: Date.now(), timer: null };
    if (listens(tabId)) return ask();
    // Its page is loading, offline or gone. An address needs no page to open it.
    if (message.path) {
      settle();
      effects.load(tabId, message.path);
    }
  }

  function ask() {
    const { tabId, message } = waiting;
    effects.send(tabId, message.id ? { id: message.id } : { path: message.path });
    waiting.timer = setTimeout(() => {
      if (message.path) {
        settle();
        effects.load(tabId, message.path);
      } else {
        waiting.timer = null;
        effects.reload(tabId); // given again once it is back
      }
    }, ACK_MS);
    waiting.timer.unref?.();
  }

  /** Gives a command that was held for a page, now that the page is there. */
  function giveHeld(tabId) {
    if (!waiting || waiting.tabId !== tabId || waiting.timer || !listens(tabId)) return;
    if (Date.now() - waiting.at > WAIT_MS) settle();
    else ask();
  }

  const rowOf = (id) => list && [...list.top, ...list.groups.flatMap(group => group.rows)].find(row => row.id === id);

  /** One teamspace is open at a time: opening one closes the rest. */
  function setGroup(id, isOpen) {
    if (!list?.groups.some(group => group.id === id)) return;
    const open = isOpen === true ? { [id]: true } : { ...currentLayout().open, [id]: false };
    layout = { ...currentLayout(), open };
    effects.changed();
  }

  function choose(item, newTab = false) {
    const tabId = effects.activeTab();
    if (!item || tabId === null || covered.has(tabId)) return;
    // Opening a page closes its teamspace: the page is in Quick Access from then on.
    const group = list.groups.find(({ rows }) => rows.some(row => row.id === item.id));
    if (group && currentLayout().open[group.id]) setGroup(group.id, false);
    if (item.path && effects.openTab(item, newTab)) return;
    give(tabId, { id: item.id, path: item.path });
  }

  const currentLayout = () => layout || cleanLayout(null);

  return {
    isOn: () => on,
    isVisible: () => on && revealed,
    layout: currentLayout,
    isCovered: () => covered.has(effects.activeTab()),
    hasDialog: (tabId) => covered.has(tabId),
    canAsk: () => listens(effects.activeTab()),
    list: () => list, // the same object until it changes
    saved: () => ({ on, layout: layout && { collapsed: layout.collapsed } }),

    /** A page asked whether to draw its own sidebar. It asks before its first paint. */
    hello(tabId) {
      known.add(tabId);
      return on;
    },

    /** Who is signed in may use this, and what it lists. `list` is absent when only the switch is known. */
    update(tabId, { enabled, list: raw, layout: theirs } = {}) {
      if (typeof enabled !== 'boolean') return;
      known.add(tabId);
      ready.add(tabId);
      if (enabled) {
        layout ??= cleanLayout(theirs);
        const next = cleanList(raw, effects.cleanPath);
        // A reload sends the same again: nothing to redraw.
        if (next && JSON.stringify(next) !== JSON.stringify(list)) list = next;
        if (on) effects.changed();
      }
      setOn(enabled);
      giveHeld(tabId);
    },

    /** A page has finished its cover, so the app has started. Later loads change nothing. */
    reveal() {
      if (revealed) return;
      revealed = true;
      effects.changed();
    },

    /** The frame of a page is up. One that never said hello is older, and draws its own sidebar. */
    framed(tabId) {
      if (!known.has(tabId)) setOn(false);
    },

    /** A load has started in it, or has ended without replacing the page (a download). */
    loading(tabId, isLoading) {
      if (isLoading) leaving.add(tabId);
      else if (leaving.delete(tabId)) giveHeld(tabId);
    },

    /** Its page has been replaced, or has died. */
    gone(tabId) {
      known.delete(tabId);
      ready.delete(tabId);
      leaving.delete(tabId);
      if (covered.delete(tabId)) effects.changed();
    },

    /** The tab is closed for good. */
    closed(tabId) {
      this.gone(tabId);
      if (waiting?.tabId === tabId) settle();
    },

    /** The next person must never see this one's pages. */
    signedOut() {
      settle();
      setOn(false);
    },

    cover(tabId, isCovered) {
      if (covered.has(tabId) === (isCovered === true)) return;
      if (isCovered === true) covered.add(tabId);
      else covered.delete(tabId);
      effects.changed();
    },

    answered(tabId) {
      if (waiting?.tabId === tabId && waiting.timer) settle();
    },

    toggle() {
      layout = { ...currentLayout(), collapsed: !currentLayout().collapsed };
      effects.changed();
    },

    setGroup,

    /** A row was clicked. `newTab`: with Cmd/Ctrl, so in a new tab even if the page has one. */
    open: (id, newTab) => choose(rowOf(id), newTab === true),

    /** An item of the account menu was chosen. */
    command: (id) => choose(list?.menu.find(item => item.id === id)),

    /** Moves the page already open in a tab to `path`. */
    go: (tabId, path) => give(tabId, { path }),
  };
}

module.exports = { createSidebar, cleanIcon, cleanList, ACK_MS, WAIT_MS };
