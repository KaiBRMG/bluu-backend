const el = (id) => document.getElementById(id);
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function setText(node, text) {
  // Only on a change: the title and message are a live region.
  if (node.textContent !== text) node.textContent = text;
}

window.updateWindow.onState(({ phase, version, percent, transferred, total }) => {
  const installing = phase === 'installing';
  const known = !installing && total > 0;
  const shown = known ? Math.min(100, Math.floor(percent)) : null;

  setText(el('title'), installing ? 'Installing update' : 'Update in progress');
  setText(el('message'), installing
    ? 'Your session is being saved. Bluu\u00a0Backend will close and reopen in a moment. Please don’t quit the app.'
    : `${version ? `Version ${version}` : 'The new version'} is downloading. Bluu\u00a0Backend will install it and reopen by itself.`);

  // Without a value the bar runs back and forth.
  if (known) el('bar').setAttribute('aria-valuenow', String(shown));
  else el('bar').removeAttribute('aria-valuenow');
  el('fill').style.width = known ? `${Math.min(100, percent)}%` : '';

  setText(el('amount'), known ? `${megabytes(transferred)} of ${megabytes(total)}` : installing ? '' : 'Starting download…');
  setText(el('percent'), known ? `${shown}%` : '');
});
