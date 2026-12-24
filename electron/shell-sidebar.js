// electron/shell-sidebar.js — draws the state main sends and reports clicks.
// Names enter the DOM only as text, and icons only as the shapes main allowed.
const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const side = $('side');
const pages = $('pages');
const scroller = element('div', 'side__groups'); // the teamspaces; at the bottom; the rows above stay put
let lastState = null;
let shown = null;
let menuByKey = false; // opened from the keyboard: start on the first item

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(shapes, className) {
  const node = document.createElementNS(SVG, 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('class', className);
  for (const [tag, attributes] of shapes) {
    const shape = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) shape.setAttribute(name, value);
    node.append(shape);
  }
  return node;
}

function drawIcon(icon) {
  if (!icon?.image) return svg(icon?.shapes ?? [], 'icon');
  const image = element('img', 'icon');
  image.src = icon.image;
  image.alt = '';
  image.draggable = false;
  return image;
}

/** Quick Access says which teamspace a page is from: its name on a line above, or on the rail its icon set into the page's own. */
function drawMarkedIcon(row) {
  const pair = element('span', 'marked');
  const seal = drawIcon(row.teamspace.icon);
  seal.classList.add('marked__seal');
  pair.append(drawIcon(row.icon), seal);
  return pair;
}

function drawRow(row) {
  const item = element('li');
  const button = element('button', 'row');
  button.type = 'button';
  button.dataset.id = row.id;
  button.dataset.name = row.name;
  button.dataset.fullName = row.fullName;
  const words = element('span', 'row__text');
  const name = element('span', 'row__name', row.name);
  if (row.teamspace) {
    button.classList.add('row--marked');
    const line = element('span', 'row__line');
    line.append(svg([['path', { d: 'm15 10 5 5-5 5' }], ['path', { d: 'M4 4v7a4 4 0 0 0 4 4h12' }]], 'row__from'), name);
    words.append(element('span', 'row__name row__teamspace', row.teamspace.name), line);
  } else {
    words.append(name);
  }
  button.append(row.teamspace?.icon ? drawMarkedIcon(row) : drawIcon(row.icon), words);
  if (row.ownWindow) {
    const arrow = svg([['path', { d: 'M7 7h10v10' }], ['path', { d: 'M7 17 17 7' }]], 'row__out');
    arrow.setAttribute('role', 'img');
    arrow.removeAttribute('aria-hidden');
    arrow.setAttribute('aria-label', 'Opens in its own window');
    button.append(arrow);
  }
  item.append(button);
  return item;
}

function drawRows(rows) {
  const list = element('ul', 'rows');
  list.append(...rows.map(drawRow));
  return list;
}

function drawGroup(group) {
  const node = element('section', 'group');
  node.dataset.id = group.id;
  const heading = element('h3', 'group__heading');
  const trigger = element('button', 'button button--ghost button--sm group__trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-controls', `group-${group.id}`);
  const label = element('span', 'group__label');
  label.append(drawIcon(group.icon), element('span', '', group.name));
  trigger.append(label, svg([['path', { d: 'm6 9 6 6 6-6' }]], 'group__chevron'));
  heading.append(trigger);
  const body = element('div', 'group__body');
  body.id = `group-${group.id}`;
  const inner = element('div', 'group__inner');
  inner.append(drawRows(group.rows));
  body.append(inner);
  node.append(heading, body);
  return node;
}

/** Quick Access: the pages opened last. */
function drawQuick(rows) {
  const node = element('section', 'quick');
  node.setAttribute('aria-label', 'Quick Access');
  node.append(element('h3', 'quick__heading', 'Quick Access'), drawRows(rows));
  return node;
}

/** On the button and at the top of its menu. */
function drawUser(user) {
  $('account').hidden = false;
  $('account').setAttribute('aria-label', `Account menu, ${user.name}`);
  for (const node of document.querySelectorAll('[data-user]')) node.textContent = user[node.dataset.user];
  for (const holder of document.querySelectorAll('.avatar')) {
    holder.querySelector('.avatar__fallback').style.background = user.colour;
    const old = holder.querySelector('img');
    if (old?.src === user.photo) continue;
    old?.remove();
    if (!user.photo) continue;
    const photo = element('img', 'avatar__image');
    photo.alt = '';
    photo.draggable = false;
    // Expired or unreachable: the initials underneath are the fallback.
    photo.addEventListener('error', () => photo.remove());
    photo.src = user.photo;
    holder.append(photo);
  }
}

function forgetUser() {
  $('account').hidden = true;
  $('account').removeAttribute('aria-label');
  for (const photo of document.querySelectorAll('.avatar img')) photo.remove();
  for (const node of document.querySelectorAll('[data-user]')) node.textContent = '';
}

function drawMenuItem(item) {
  const button = element('button', `menu-item${item.danger ? ' menu-item--danger' : ''}`);
  button.type = 'button';
  button.tabIndex = -1;
  button.dataset.slot = 'menu-item';
  button.dataset.id = item.id;
  button.dataset.needsPage = String(!item.path);
  button.setAttribute('role', 'menuitem');
  const label = element('span', '', item.label);
  label.dataset.slot = 'label';
  button.append(drawIcon(item.icon), label);
  return button;
}

function drawMenu({ menuOpen, canAsk, version }) {
  $('version').textContent = `v${version}`;
  for (const item of $('items').children) {
    item.disabled = !canAsk && item.dataset.needsPage === 'true';
    item.dataset.disabled = String(item.disabled);
  }
  if ($('menu').hidden !== menuOpen) return;
  $('menu').hidden = !menuOpen;
  $('account').setAttribute('aria-expanded', String(menuOpen));
  if (menuOpen) (menuByKey ? $('items').querySelector(':enabled') : $('items'))?.focus();
}

function drawList(list) {
  const { scrollTop } = scroller;
  scroller.replaceChildren(...(list?.groups ?? []).map(drawGroup));
  pages.replaceChildren(...(list ? [drawRows(list.top), ...(list.quick.length ? [drawQuick(list.quick)] : []), scroller] : []));
  scroller.scrollTop = scrollTop;
  $('items').replaceChildren(...(list?.menu ?? []).map(drawMenuItem));
  if (list) drawUser(list.user);
  else forgetUser();
  if (lastState) draw(lastState); // the new rows know neither which is active nor which groups are open
}

function draw(state) {
  lastState = state;
  const { collapsed } = state;
  document.body.style.zoom = String(state.zoom);
  side.dataset.collapsed = String(collapsed);

  for (const row of pages.querySelectorAll('.row')) {
    if (row.dataset.id === state.active) row.setAttribute('aria-current', 'page');
    else row.removeAttribute('aria-current');
    // "Admin" and "Dashboard" each exist in two portals with the same icon.
    if (collapsed) {
      row.title = row.dataset.fullName;
      row.setAttribute('aria-label', row.dataset.fullName);
    } else {
      row.removeAttribute('title');
      row.removeAttribute('aria-label');
    }
  }
  for (const group of pages.querySelectorAll('.group')) {
    const open = collapsed || (state.open[group.dataset.id] ?? false);
    group.dataset.open = String(open);
    group.querySelector('.group__trigger').setAttribute('aria-expanded', String(open));
    group.querySelector('.group__body').inert = !open;
  }

  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  $('toggle').setAttribute('aria-label', label);
  $('toggle').title = `${label} (${state.key}B)`;
  drawMenu(state);
  $('cover').dataset.shown = String(state.covered);
  for (const child of side.children) if (child.id !== 'cover') child.inert = state.covered;

  // Only when the page changes, or a redraw would undo the person's own scrolling.
  const row = pages.querySelector('[aria-current]');
  if (row && state.active !== shown && !row.closest('[inert]')) row.scrollIntoView({ block: 'nearest' });
  if (row) shown = state.active;
}

const { act } = window.shellSidebar;
const openRow = (id, event) => act('open', { id, newTab: event.metaKey || event.ctrlKey });
$('home').addEventListener('click', (event) => openRow('home', event));
$('toggle').addEventListener('click', () => act('toggle'));
$('account').addEventListener('click', (event) => {
  menuByKey = event.detail === 0;
  act('menu', $('menu').hidden);
});

const closeMenu = () => { if (!$('menu').hidden) act('menu', false); };
$('items').addEventListener('click', (event) => {
  const item = event.target.closest('.menu-item');
  if (!item) return;
  closeMenu();
  act('command', item.dataset.id);
});
$('menu').addEventListener('keydown', (event) => {
  const items = [...$('items').querySelectorAll(':enabled')];
  const at = items.indexOf(document.activeElement);
  const next = {
    ArrowDown: (at + 1) % items.length,
    ArrowUp: at < 1 ? items.length - 1 : at - 1,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (next !== undefined) items[next]?.focus();
  else if (event.key === 'Escape' || event.key === 'Tab') {
    $('account').focus();
    closeMenu();
  } else return;
  event.preventDefault();
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('#menu, #account')) closeMenu();
});
// The page, the bar or another app was clicked.
window.addEventListener('blur', closeMenu);
pages.addEventListener('click', (event) => {
  const row = event.target.closest('.row');
  if (row) return openRow(row.dataset.id, event);
  const trigger = event.target.closest('.group__trigger');
  if (trigger) {
    act('group', { id: trigger.closest('.group').dataset.id, open: trigger.getAttribute('aria-expanded') !== 'true' });
  }
});
for (const event of ['focus', 'click']) {
  $('end').addEventListener(event, () => { $('end').blur(); act('page'); });
}
window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'b') {
    event.preventDefault();
    act('toggle');
  }
});

window.shellSidebar.onFocus(() => (side.dataset.collapsed === 'true' ? $('toggle') : $('home')).focus());
window.shellSidebar.onList(drawList);
window.shellSidebar.onState(draw);
window.shellSidebar.ready();
