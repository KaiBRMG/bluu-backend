// electron/shell-sidebar.js — draws the state main sends and reports clicks.
// Names enter the DOM only as text, and icons only as the shapes main allowed.
const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const side = $('side');
const pages = $('pages');
let lastState = null;
let shown = null;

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

function drawRow(row) {
  const item = element('li');
  const button = element('button', 'row');
  button.type = 'button';
  button.dataset.id = row.id;
  button.dataset.name = row.name;
  button.dataset.fullName = row.fullName;
  button.append(drawIcon(row.icon), element('span', 'row__name', row.name));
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

function drawUser(user) {
  $('account').hidden = false;
  $('account').setAttribute('aria-label', `Account menu, ${user.name}`);
  $('name').textContent = user.name;
  $('group').textContent = user.groupName;
  $('initials').textContent = user.initials;
  $('initials').style.background = user.colour;
  const holder = $('initials').parentElement;
  const old = holder.querySelector('img');
  if (old?.src === user.photo) return;
  old?.remove();
  if (!user.photo) return;
  const photo = element('img', 'avatar__image');
  photo.alt = '';
  photo.draggable = false;
  // Expired or unreachable: the initials underneath are the fallback.
  photo.addEventListener('error', () => photo.remove());
  photo.src = user.photo;
  holder.append(photo);
}

function forgetUser() {
  $('account').hidden = true;
  $('account').removeAttribute('aria-label');
  $('initials').parentElement.querySelector('img')?.remove();
  for (const id of ['name', 'group', 'initials']) $(id).textContent = '';
}

function drawList(list) {
  const { scrollTop } = pages;
  pages.replaceChildren(...(list ? [drawRows(list.top), ...list.groups.map(drawGroup)] : []));
  pages.scrollTop = scrollTop;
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
    const open = collapsed || (state.open[group.dataset.id] ?? true);
    group.dataset.open = String(open);
    group.querySelector('.group__trigger').setAttribute('aria-expanded', String(open));
    group.querySelector('.group__body').inert = !open;
  }

  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  $('toggle').setAttribute('aria-label', label);
  $('toggle').title = `${label} (${state.key}B)`;
  $('cover').dataset.shown = String(state.covered);
  for (const child of side.children) if (child.id !== 'cover') child.inert = state.covered;

  // Only when the page changes, or a redraw would undo the person's own scrolling.
  const row = pages.querySelector('[aria-current]');
  if (row && state.active !== shown && !row.closest('[inert]')) row.scrollIntoView({ block: 'nearest' });
  if (row) shown = state.active;
}

const { act } = window.shellSidebar;
$('home').addEventListener('click', () => act('open', 'home'));
$('toggle').addEventListener('click', () => act('toggle'));
$('account').addEventListener('click', () => {
  const { left, top } = $('account').getBoundingClientRect();
  act('menu', { x: left, y: top });
});
pages.addEventListener('click', (event) => {
  const row = event.target.closest('.row');
  if (row) return act('open', row.dataset.id);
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
