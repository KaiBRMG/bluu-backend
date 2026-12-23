// electron/shell-bar.js — draws the state main sends and reports clicks. Page
// titles only ever enter the DOM as text.
const $ = (id) => document.getElementById(id);
const bar = $('bar');
const strip = $('tabs');
let shownTab = null;

function drawTab(node, tab, closable) {
  const select = node.querySelector('.tab__select');
  const close = node.querySelector('.tab__close');
  node.dataset.id = String(tab.id);
  node.dataset.active = String(tab.active);
  select.setAttribute('aria-selected', String(tab.active));
  select.title = tab.title;
  node.querySelector('.tab__title').textContent = tab.title;
  close.setAttribute('aria-label', `Close ${tab.title}`);
  close.hidden = !closable;
}

function draw(state) {
  const key = state.platform === 'darwin' ? '⌘' : 'Ctrl+';
  bar.dataset.platform = state.platform;
  bar.dataset.fullscreen = String(state.fullscreen);
  bar.dataset.blank = String(state.blank);
  $('back').disabled = !state.canGoBack;
  $('forward').disabled = !state.canGoForward;
  $('back').title = `Back (${key}[)`;
  $('forward').title = `Forward (${key}])`;
  $('reload').title = `Reload (${key}R)`;
  $('add').title = `Open a page (${key}T)`;
  $('add').hidden = !state.canAdd;
  $('version').textContent = state.version;

  // Nodes are kept by tab, so a title change does not drop hover or focus.
  const nodes = new Map([...strip.children].map(node => [node.dataset.id, node]));
  state.tabs.forEach((tab, index) => {
    const id = String(tab.id);
    const node = nodes.get(id) || $('tab').content.firstElementChild.cloneNode(true);
    nodes.delete(id);
    drawTab(node, tab, state.closable);
    if (strip.children[index] !== node) strip.insertBefore(node, strip.children[index] || null);
  });
  for (const node of nodes.values()) node.remove();

  // Only when the tab changes, or a redraw would undo the person's own scrolling.
  const active = strip.querySelector('[data-active="true"]');
  if (active && active.dataset.id !== shownTab) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  shownTab = active ? active.dataset.id : null;
}

for (const action of ['back', 'forward', 'reload', 'add']) {
  $(action).addEventListener('click', () => window.shellBar.act(action));
}
strip.addEventListener('click', (event) => {
  const node = event.target.closest('.tab');
  if (!node) return;
  window.shellBar.act(event.target.closest('.tab__close') ? 'close' : 'activate', Number(node.dataset.id));
});

window.shellBar.onState(draw);
window.shellBar.ready();
