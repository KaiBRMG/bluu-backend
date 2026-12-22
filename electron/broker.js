// electron/broker.js
//
// The service broker: decides WHERE each service runs (the page or the hidden
// service host), and supervises the host. REDESIGN.md §2.4–§2.6 and §5.6;
// documentation/electron.md "The service host".
//
// Deliberately has no Electron import and no timers of its own making: every
// effect is injected, so the rules below are unit-tested in plain Node
// (tests/electron-broker). main.js owns windows, senders and IPC.
//
// It knows services only by NAME. A service tells it two generic things with
// each publish, and that is all the broker needs to supervise one it has never
// heard of (which is what lets a later service ship as a web deploy):
//   • `hold`   — it is mid-something (a shift is open). Where it runs is frozen.
//   • `resume` — an opaque value handed back to the next copy after a crash.

/** Bumped only when the host.* / services.* message shapes change. */
const CONTRACT = 1;

const FAILURE_WINDOW_MS = 60000;
const FAILURE_MAX = 3; // restarts allowed inside the window
const UNCLAIMED_MAX = 3; // consecutive starts that never produced a service
const RESTART_DELAY_MS = 500;
const CLAIM_TIMEOUT_MS = 45000; // longer than AuthProvider's 12s auth failsafe
const LOAD_RETRY_BASE_MS = 2000;
const LOAD_RETRY_MAX_MS = 30000;
const LOAD_HANG_MS = 30000; // a load that neither finishes nor fails (a dead socket)
const COMMAND_TIMEOUT_MS = 60000;
const STATE_MAX_CHARS = 256 * 1024;
const EVENT_QUEUE_MAX = 200;
const HELD_MAX_CHARS = 64 * 1024 * 1024; // a snip carries its PNG

const NAME = /^[a-z][a-z0-9-]{0,31}$/;

/**
 * @param effects
 *   loadHost()                 create the host window, or reload it if it exists
 *   stopHost()                 destroy the host window
 *   toHost(channel, payload)
 *   toTabs(channel, payload)
 *   onServiceDown(name)        its process is gone for good (stopped or released)
 */
function createBroker({ effects, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const services = new Map();
  let hostAlive = false; // a window exists (loading or loaded)
  let hostLoaded = false; // its document finished loading
  let loadTimer = null; // pending restart, load retry, or hang guard
  let loadDelay = LOAD_RETRY_BASE_MS;
  let nextCommandId = 1;
  let shutDown = false;

  function service(name) {
    if (!services.has(name)) {
      services.set(name, {
        name,
        owner: null, // null | 'page' | 'host'
        phase: 'idle', // host-owned only: 'starting' | 'running' | 'stopped'
        since: now(), // when `phase` last changed
        hold: false,
        resume: null,
        state: null,
        version: null,
        capabilities: [],
        generation: 0, // a new value tells the host to mount a fresh copy
        failures: [],
        unclaimed: 0,
        claimTimer: null,
        commands: new Map(), // id -> { op, args, sent, settle, timer }
        events: [], // power events held while no copy is running
        held: [], // { channel, payload, size } likewise, for the service's own channels
      });
    }
    return services.get(name);
  }

  const hosted = () => [...services.values()].filter((s) => s.owner === 'host');
  const wanted = () => hosted().filter((s) => s.phase !== 'stopped');
  const isIdle = (s) => !s.hold && s.commands.size === 0;

  function setPhase(s, phase) {
    if (s.phase === phase) return;
    s.phase = phase;
    s.since = now();
  }

  // ── What the outside sees ───────────────────────────────────────────

  function status() {
    const out = {};
    for (const s of services.values()) {
      out[s.name] = {
        owner: s.owner,
        phase: s.phase,
        hold: s.hold,
        since: s.since,
        version: s.version,
        capabilities: s.capabilities,
      };
    }
    return { contract: CONTRACT, services: out };
  }

  const broadcastStatus = () => effects.toTabs('services:status', status());

  /** The list the host should be running. `generation` keys each copy. */
  const wantedList = () => wanted().map((s) => ({ name: s.name, generation: s.generation }));
  const pushWanted = () => {
    if (hostLoaded) effects.toHost('host:wanted', wantedList());
  };

  // ── Commands ────────────────────────────────────────────────────────

  function settle(s, id, result) {
    const cmd = s.commands.get(id);
    if (!cmd) return;
    s.commands.delete(id);
    clearTimer(cmd.timer);
    cmd.settle(result);
  }

  function failCommands(s, error, { onlySent = false } = {}) {
    for (const [id, cmd] of [...s.commands]) {
      if (!onlySent || cmd.sent) settle(s, id, { ok: false, error });
    }
  }

  function dispatchCommands(s) {
    for (const [id, cmd] of s.commands) {
      if (cmd.sent) continue;
      cmd.sent = true;
      effects.toHost('host:command', { service: s.name, id, op: cmd.op, args: cmd.args });
    }
  }

  /** Never rejects: resolves `{ ok, value?, error? }`. Waits out a restart. */
  function command(name, op, args) {
    if (!NAME.test(name) || typeof op !== 'string') return Promise.resolve({ ok: false, error: 'bad-command' });
    const s = service(name);
    if (s.owner !== 'host') return Promise.resolve({ ok: false, error: 'not-hosted' });
    if (s.phase === 'stopped') return Promise.resolve({ ok: false, error: 'stopped' });
    return new Promise((resolve) => {
      const id = nextCommandId++;
      const timer = setTimer(() => settle(s, id, { ok: false, error: 'timeout' }), COMMAND_TIMEOUT_MS);
      s.commands.set(id, { op, args, sent: false, settle: resolve, timer });
      if (s.phase === 'running') dispatchCommands(s);
    });
  }

  function commandResult(name, id, result) {
    if (!services.has(name)) return;
    const ok = !!(result && result.ok);
    settle(services.get(name), id, ok ? { ok, value: result.value } : { ok, error: (result && result.error) || 'failed' });
  }

  // ── Host lifetime ───────────────────────────────────────────────────

  function clearLoadTimer() {
    clearTimer(loadTimer);
    loadTimer = null;
  }

  function loadHost() {
    clearLoadTimer();
    hostAlive = true;
    hostLoaded = false;
    loadTimer = setTimer(loadHost, LOAD_HANG_MS);
    effects.loadHost();
  }

  function scheduleLoad(delay) {
    clearLoadTimer();
    loadTimer = setTimer(loadHost, delay);
  }

  function stopHost() {
    clearLoadTimer();
    hostAlive = false;
    hostLoaded = false;
    effects.stopHost();
  }

  function ensureHost() {
    if (shutDown || hostAlive || loadTimer) return;
    loadHost();
  }

  function clearClaimTimer(s) {
    clearTimer(s.claimTimer);
    s.claimTimer = null;
  }

  function armClaimTimer(s) {
    clearClaimTimer(s);
    s.claimTimer = setTimer(() => {
      s.claimTimer = null;
      s.unclaimed += 1;
      if (s.unclaimed >= UNCLAIMED_MAX) {
        stopService(s);
      } else if (hosted().some((o) => o.phase === 'running')) {
        s.generation += 1;
        armClaimTimer(s);
        pushWanted();
      } else {
        // The document loaded and runs nothing: an error page, or a bundle too
        // broken to start. Only a fresh load can change that.
        loadHost();
      }
      broadcastStatus();
    }, CLAIM_TIMEOUT_MS);
  }

  /** The copy is gone (crash, navigation). Its state, hold and queue stay. */
  function unclaim(s) {
    clearClaimTimer(s);
    s.version = null;
    s.capabilities = [];
    failCommands(s, 'interrupted', { onlySent: true });
    if (s.phase === 'running') setPhase(s, 'starting');
  }

  function stopService(s) {
    unclaim(s);
    setPhase(s, 'stopped');
    failCommands(s, 'stopped');
    effects.onServiceDown(s.name);
    if (!wanted().length) stopHost();
  }

  /** Counts a crash. True when the service has used up its restarts. */
  function overLimit(s) {
    const at = now();
    s.failures = s.failures.filter((t) => at - t < FAILURE_WINDOW_MS);
    s.failures.push(at);
    return s.failures.length > FAILURE_MAX;
  }

  // ── Ownership ───────────────────────────────────────────────────────

  function release(s) {
    unclaim(s);
    failCommands(s, 'not-hosted');
    s.owner = null;
    s.phase = 'idle';
    s.state = null;
    s.events = [];
    s.held = [];
    effects.onServiceDown(s.name);
    if (wanted().length) pushWanted();
    else stopHost();
  }

  /**
   * "Where does this service run?" — asked by a page before it starts its own
   * copy. THE one place that is decided, so a page reloaded mid-shift (or with
   * the rollout switch flipped since) cannot start a second engine.
   *
   * Returns `resume` only when a page takes over from a host that stopped for
   * good: the window is destroyed, so there is still exactly one copy.
   */
  function acquire(name, { preferHost = false } = {}) {
    if (!NAME.test(name) || shutDown) return { owner: 'page', resume: null };
    const s = service(name);

    if (s.owner === 'host') {
      const stopped = s.phase === 'stopped';
      if (preferHost || (!stopped && !isIdle(s))) {
        ensureHostFor(s);
        return { owner: 'host', resume: null };
      }
      const resume = stopped && s.hold ? s.resume : null;
      release(s);
      s.owner = 'page';
      broadcastStatus();
      return { owner: 'page', resume };
    }

    if (preferHost && !(s.owner === 'page' && s.hold)) {
      s.owner = 'host';
      s.hold = false;
      s.resume = null;
      s.failures = [];
      // `unclaimed` is NOT reset: only a claim proves the host works. A host
      // that cannot restore sign-in gives the service up each time, and the
      // page asks again, so resetting here would loop forever.
      start(s);
      return { owner: 'host', resume: null };
    }
    s.owner = 'page';
    return { owner: 'page', resume: null };
  }

  function start(s) {
    s.phase = 'starting';
    s.since = now();
    s.generation += 1;
    ensureHostFor(s);
    broadcastStatus();
  }

  function ensureHostFor(s) {
    if (s.phase === 'stopped') return;
    if (hostLoaded && s.phase === 'starting' && !s.claimTimer) {
      armClaimTimer(s);
      pushWanted();
    }
    ensureHost();
  }

  /** The Retry button. */
  function retry(name) {
    const s = services.get(name);
    if (s?.phase !== 'stopped' || shutDown) return false;
    s.failures = [];
    s.unclaimed = 0;
    start(s);
    return true;
  }

  /** The page's own copy says whether it is mid-something. */
  function report(name, { hold } = {}) {
    const s = services.get(name);
    if (s && s.owner === 'page') s.hold = !!hold;
  }

  // ── Messages from the host ──────────────────────────────────────────

  function claim(name, { version, capabilities, generation } = {}) {
    const s = services.get(name);
    if (s?.phase !== 'starting') return { ok: false, error: 'not-wanted' };
    // A copy the broker has already replaced must not take the new one's place.
    if (generation !== s.generation) return { ok: false, error: 'superseded' };
    clearClaimTimer(s);
    s.unclaimed = 0;
    s.version = Number.isFinite(version) ? version : null;
    s.capabilities = Array.isArray(capabilities) ? capabilities.filter((c) => typeof c === 'string').slice(0, 32) : [];
    setPhase(s, 'running');
    loadDelay = LOAD_RETRY_BASE_MS;
    const events = s.events;
    s.events = [];
    broadcastStatus();
    // After the reply below, which is what lets the service subscribe first.
    setTimer(() => {
      if (s.phase !== 'running') return;
      for (const { channel, payload } of s.held.splice(0)) effects.toHost(channel, payload);
      dispatchCommands(s);
    }, 0);
    return { ok: true, contract: CONTRACT, resume: s.hold ? s.resume : null, events };
  }

  function publish(name, state, { hold = false, resume = null } = {}) {
    const s = services.get(name);
    if (s?.phase !== 'running') return { ok: false, error: 'not-claimed' };
    let size;
    try {
      size = JSON.stringify([state, resume]).length;
    } catch {
      return { ok: false, error: 'bad-state' };
    }
    if (size > STATE_MAX_CHARS) return { ok: false, error: 'too-large' };
    s.state = state;
    s.hold = !!hold;
    s.resume = resume;
    effects.toTabs('services:state', { service: name, state });
    return { ok: true };
  }

  /** A service threw inside its error boundary; the host itself is fine. */
  function serviceFailed(name) {
    const s = services.get(name);
    if (!s || s.owner !== 'host' || s.phase === 'stopped') return;
    unclaim(s);
    if (overLimit(s)) {
      stopService(s);
    } else {
      s.generation += 1;
      armClaimTimer(s);
      pushWanted();
    }
    broadcastStatus();
  }

  /** The host has no signed-in user: nothing it runs can continue. */
  function signedOut() {
    for (const s of hosted()) {
      const claimed = s.phase === 'running';
      unclaim(s);
      failCommands(s, 'signed-out');
      s.hold = false;
      s.resume = null;
      s.state = null;
      s.events = [];
      s.held = [];
      effects.onServiceDown(s.name);
      // Never having claimed means auth could not be restored in the host at
      // all. Pages will ask again, so bound it or that loops forever.
      if (!claimed) s.unclaimed += 1;
      if (s.unclaimed >= UNCLAIMED_MAX) {
        setPhase(s, 'stopped');
      } else {
        s.phase = 'idle';
        s.owner = null;
      }
    }
    stopHost();
    broadcastStatus();
  }

  /** The host found a newer deployment. Reload it only between shifts. */
  function requestReload() {
    if (!hostLoaded || !hosted().every(isIdle)) return false;
    for (const s of wanted()) unclaim(s);
    loadHost();
    broadcastStatus();
    return true;
  }

  // ── Window events, reported by main ─────────────────────────────────

  function hostDidLoad() {
    if (!hostAlive) return;
    clearLoadTimer();
    hostLoaded = true;
    for (const s of wanted()) if (s.phase === 'starting') armClaimTimer(s);
    pushWanted();
  }

  /** Its document is being replaced (a reload the page issued itself). */
  function hostUnloaded() {
    if (!hostLoaded) return;
    hostLoaded = false;
    scheduleLoad(LOAD_HANG_MS);
    for (const s of wanted()) unclaim(s);
    broadcastStatus();
  }

  /** Offline, DNS, a captive portal. Not a crash: retried for as long as it takes. */
  function hostLoadFailed() {
    if (!hostAlive || shutDown) return;
    hostLoaded = false;
    hostAlive = false;
    scheduleLoad(loadDelay);
    loadDelay = Math.min(loadDelay * 2, LOAD_RETRY_MAX_MS);
  }

  /** The network may be back (wake, unlock): do not wait out the backoff. */
  function retryLoad() {
    if (!loadTimer || shutDown) return;
    loadDelay = LOAD_RETRY_BASE_MS;
    loadHost();
  }

  function hostGone() {
    if (!hostAlive || shutDown) return;
    hostAlive = false;
    hostLoaded = false;
    // Its renderer is dead but the window may not be: always start clean.
    effects.stopHost();
    for (const s of wanted()) {
      unclaim(s);
      if (overLimit(s)) stopService(s);
      else s.generation += 1;
    }
    if (wanted().length) scheduleLoad(RESTART_DELAY_MS);
    broadcastStatus();
  }

  // ── Power and focus events ──────────────────────────────────────────

  /**
   * Hands an event to every hosted service. While one has no running copy the
   * event is kept WITH its original timestamp and returned by the next claim,
   * so a suspend that lands during a restart is not lost. Focus is a prompt to
   * recompute, worthless later, so it is not kept.
   */
  function event(payload, { queue = true } = {}) {
    for (const s of wanted()) {
      if (s.phase === 'running') {
        effects.toHost('host:event', { service: s.name, ...payload });
      } else if (queue && s.events.length < EVENT_QUEUE_MAX) {
        s.events.push(payload);
      }
    }
  }

  /**
   * One of a hosted service's own channels. Held while no copy is running, so a
   * snip taken during a restart is not lost; `queue: false` for what is
   * worthless late (a sound, a progress tick).
   */
  function deliver(name, channel, payload, { queue = true } = {}) {
    const s = service(name);
    if (s.phase === 'running' && !s.held.length) {
      effects.toHost(channel, payload);
      return;
    }
    if (!queue || s.held.length >= EVENT_QUEUE_MAX) return;
    const size = payloadSize(payload);
    if (s.held.reduce((total, m) => total + m.size, size) > HELD_MAX_CHARS) return;
    s.held.push({ channel, payload, size });
  }

  /** The app is quitting or installing: no restarts from here on. */
  function shutdown() {
    if (shutDown) return;
    shutDown = true;
    for (const s of services.values()) {
      clearClaimTimer(s);
      failCommands(s, 'quitting');
      // A main window recreated after this (macOS Dock) runs its own copy, as
      // before the host existed; it must not be refused as a non-owner.
      s.owner = null;
      s.phase = 'idle';
    }
    stopHost();
  }

  return {
    // pages
    status,
    acquire,
    report,
    command,
    retry,
    getState: (name) => (services.has(name) ? services.get(name).state : null),
    // host
    wantedList,
    claim,
    publish,
    commandResult,
    serviceFailed,
    signedOut,
    requestReload,
    // window events
    hostDidLoad,
    hostUnloaded,
    hostLoadFailed,
    hostGone,
    retryLoad,
    shutdown,
    // main's own questions
    event,
    deliver,
    /** Something in the host may need to finish before the app goes. */
    hasRunning: () => hosted().some((s) => s.phase === 'running'),
    /** The host is the place this service belongs, running or not. */
    isHosted: (name) => services.get(name)?.owner === 'host',
    /** ...and a live copy is there to receive messages now. */
    isClaimed: (name) => services.get(name)?.phase === 'running',
    isHeld: (name) => !!services.get(name)?.hold,
  };
}

/** Cheap and approximate: only large strings and byte arrays matter. */
function payloadSize(payload) {
  if (!payload || typeof payload !== 'object') return 0;
  return Object.values(payload).reduce((n, v) => n + (typeof v === 'string' ? v.length : v?.byteLength || 0), 0);
}

module.exports = { createBroker };
