const test = require('node:test');
const assert = require('node:assert/strict');
const { createBroker } = require('../../electron/broker.js');

/** A broker with a hand-cranked clock and recorded effects. */
function setup() {
  let clock = 1_000_000;
  let seq = 0;
  const timers = new Map();
  const log = { loads: 0, stops: 0, down: [], host: [], tabs: [] };
  const broker = createBroker({
    now: () => clock,
    setTimer: (fn, ms) => { timers.set(++seq, { fn, at: clock + ms }); return seq; },
    clearTimer: (id) => timers.delete(id),
    effects: {
      loadHost: () => { log.loads += 1; },
      stopHost: () => { log.stops += 1; },
      toHost: (channel, payload) => log.host.push({ channel, payload }),
      toTabs: (channel, payload) => log.tabs.push({ channel, payload }),
      onServiceDown: (name) => log.down.push(name),
    },
  });
  const advance = (ms) => {
    const end = clock + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      clock = Math.max(clock, due[1].at);
      due[1].fn();
    }
    clock = end;
  };
  const claim = () => broker.claim('tracking', { version: 1, generation: broker.wantedList()[0]?.generation });
  const boot = () => { broker.hostDidLoad(); const r = claim(); advance(0); return r; };
  const phase = () => broker.status().services.tracking.phase;
  const sent = (channel) => log.host.filter((m) => m.channel === channel).map((m) => m.payload);
  return { broker, log, advance, claim, boot, phase, sent };
}

const HOST = { preferHost: true };
const PAGE = { preferHost: false };
const OPEN = { hold: true, resume: { sessionId: 's1' } };

test('does nothing until a page asks for the host', () => {
  const { broker, log } = setup();
  assert.equal(broker.acquire('tracking', PAGE).owner, 'page');
  broker.event({ event: 'suspend', at: 1 });
  assert.equal(log.loads, 0);
  assert.equal(broker.isHosted('tracking'), false);
});

test('starts one host however many pages ask', () => {
  const { broker, log, boot } = setup();
  broker.acquire('tracking', HOST);
  broker.acquire('tracking', HOST);
  boot();
  broker.acquire('tracking', HOST);
  assert.equal(log.loads, 1);
});

test('switch off mid-shift: the host keeps the session', () => {
  const { broker, boot, log } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', { a: 1 }, OPEN);
  assert.equal(broker.acquire('tracking', PAGE).owner, 'host');
  assert.equal(log.stops, 0);
  broker.publish('tracking', { a: 2 }, { hold: false });
  assert.equal(broker.acquire('tracking', PAGE).owner, 'page');
  assert.equal(log.stops, 1);
});

test('switch on mid-shift: the page keeps the session until clock-out', () => {
  const { broker, log } = setup();
  broker.acquire('tracking', PAGE);
  broker.report('tracking', { hold: true });
  assert.equal(broker.acquire('tracking', HOST).owner, 'page');
  assert.equal(log.loads, 0);
  broker.report('tracking', { hold: false });
  assert.equal(broker.acquire('tracking', HOST).owner, 'host');
});

test('a command in flight also freezes ownership', async () => {
  const { broker, boot, sent } = setup();
  broker.acquire('tracking', HOST); boot();
  const done = broker.command('tracking', 'startTracking');
  assert.equal(broker.acquire('tracking', PAGE).owner, 'host');
  broker.commandResult('tracking', sent('host:command')[0].id, { ok: true, value: 7 });
  assert.deepEqual(await done, { ok: true, value: 7 });
});

test('crash: restarts, keeps state, hands back the resume token', () => {
  const { broker, log, advance, boot, phase } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', { a: 1 }, OPEN);
  broker.hostGone();
  assert.equal(phase(), 'starting');
  assert.deepEqual(broker.getState('tracking'), { a: 1 });
  assert.equal(broker.isHeld('tracking'), true);
  advance(500);
  assert.equal(log.loads, 2);
  assert.deepEqual(boot().resume, { sessionId: 's1' });
  assert.equal(phase(), 'running');
});

test('a crash while clocked out resumes nothing', () => {
  const { broker, advance, boot } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', {}, { hold: false, resume: { sessionId: 'old' } });
  broker.hostGone(); advance(500);
  assert.equal(boot().resume, null);
});

test('stops after 3 restarts in 60s, and Retry starts it again', () => {
  const { broker, log, advance, boot, phase } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', {}, OPEN);
  for (let i = 0; i < 3; i++) { broker.hostGone(); advance(500); boot(); }
  assert.equal(phase(), 'running');
  broker.hostGone();
  assert.equal(phase(), 'stopped');
  assert.deepEqual(log.down, ['tracking']);
  const { loads } = log;
  advance(120_000);
  assert.equal(log.loads, loads);
  assert.equal(broker.retry('tracking'), true);
  assert.equal(log.loads, loads + 1);
  assert.deepEqual(boot().resume, { sessionId: 's1' });
});

test('crashes spread over more than 60s never stop it', () => {
  const { broker, advance, boot, phase } = setup();
  broker.acquire('tracking', HOST); boot();
  for (let i = 0; i < 10; i++) { broker.hostGone(); advance(500); boot(); advance(30_000); }
  assert.equal(phase(), 'running');
});

test('a page may take over only from a stopped host, with the session', () => {
  const { broker, advance, boot, phase } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', {}, OPEN);
  broker.hostGone();
  assert.equal(broker.acquire('tracking', PAGE).owner, 'host', 'restarting is not stopped');
  for (let i = 0; i < 3; i++) { advance(500); boot(); broker.hostGone(); }
  assert.equal(phase(), 'stopped');
  assert.deepEqual(broker.acquire('tracking', PAGE), { owner: 'page', resume: { sessionId: 's1' } });
  assert.equal(broker.claim('tracking', { generation: 99 }).ok, false);
});

test('power events during a restart are held with their timestamps', () => {
  const { broker, advance, boot, sent } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.event({ event: 'lock', at: 10 });
  broker.hostGone();
  broker.event({ event: 'suspend', at: 20 });
  broker.event({ event: 'focus', at: 25 }, { queue: false });
  advance(500);
  assert.deepEqual(boot().events, [{ event: 'suspend', at: 20 }]);
  broker.event({ event: 'resume', at: 30 });
  assert.deepEqual(sent('host:event').map((e) => e.event), ['lock', 'resume']);
});

test('commands: sent ones fail on a crash, waiting ones survive it', async () => {
  const { broker, advance, boot, sent } = setup();
  broker.acquire('tracking', HOST); boot();
  const lost = broker.command('tracking', 'startBreak');
  broker.hostGone();
  const waiting = broker.command('tracking', 'endBreak');
  assert.deepEqual(await lost, { ok: false, error: 'interrupted' });
  advance(500); boot();
  const last = sent('host:command').at(-1);
  assert.equal(last.op, 'endBreak');
  broker.commandResult('tracking', last.id, { ok: true });
  assert.equal((await waiting).ok, true);
});

test('commands time out and are refused where nothing can run them', async () => {
  const { broker, advance, boot } = setup();
  assert.equal((await broker.command('tracking', 'x')).error, 'not-hosted');
  broker.acquire('tracking', HOST); boot();
  const slow = broker.command('tracking', 'x');
  advance(60_000);
  assert.equal((await slow).error, 'timeout');
});

test('refuses a second claim, a superseded copy and an unclaimed publish', () => {
  const { broker, boot, claim } = setup();
  assert.equal(broker.publish('tracking', {}, {}).ok, false);
  broker.acquire('tracking', HOST);
  broker.hostDidLoad();
  assert.equal(broker.claim('tracking', { generation: 0 }).error, 'superseded');
  assert.equal(broker.claim('snips', { generation: 1 }).ok, false);
  assert.equal(boot().ok, true);
  assert.equal(claim().ok, false);
  assert.equal(broker.publish('tracking', 'x'.repeat(300_000), {}).error, 'too-large');
});

test('one failing service restarts alone, then stops', () => {
  const { broker, log, claim, boot, phase, advance } = setup();
  broker.acquire('tracking', HOST); boot();
  for (let i = 0; i < 3; i++) { broker.serviceFailed('tracking'); assert.equal(claim().ok, true); advance(0); }
  assert.equal(log.loads, 1);
  broker.serviceFailed('tracking');
  assert.equal(phase(), 'stopped');
});

test('a page that loads but never claims is reloaded, then stopped', () => {
  const { broker, log, advance, phase } = setup();
  broker.acquire('tracking', HOST);
  for (let i = 0; i < 3; i++) { broker.hostDidLoad(); advance(45_000); }
  assert.equal(phase(), 'stopped');
  assert.equal(log.loads, 3);
});

test('offline: keeps retrying with backoff, and at once on wake', () => {
  const { broker, log, advance, phase } = setup();
  broker.acquire('tracking', HOST);
  for (let i = 0; i < 20; i++) { broker.hostLoadFailed(); advance(30_000); }
  assert.equal(phase(), 'starting');
  assert.equal(log.loads, 21);
  broker.hostLoadFailed();
  broker.retryLoad();
  assert.equal(log.loads, 22);
});

test('a load that hangs is tried again', () => {
  const { broker, log, advance } = setup();
  broker.acquire('tracking', HOST);
  advance(30_000);
  assert.equal(log.loads, 2);
});

test('sign-out destroys the host and forgets the session', () => {
  const { broker, log, boot } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', { a: 1 }, OPEN);
  broker.signedOut();
  assert.equal(log.stops, 1);
  assert.equal(broker.isHosted('tracking'), false);
  assert.equal(broker.getState('tracking'), null);
  assert.equal(broker.isHeld('tracking'), false);
});

test('reloads for a deployment only between shifts', () => {
  const { broker, log, boot } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.publish('tracking', {}, OPEN);
  assert.equal(broker.requestReload(), false);
  broker.publish('tracking', {}, { hold: false });
  assert.equal(broker.requestReload(), true);
  assert.equal(log.loads, 2);
});

test('shutdown never restarts anything', () => {
  const { broker, log, boot, advance } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.shutdown();
  broker.hostGone();
  advance(120_000);
  assert.equal(log.loads, 1);
  assert.equal(broker.acquire('tracking', HOST).owner, 'page');
});

test('a host that can never restore sign-in stops instead of looping', () => {
  const { broker, log, phase } = setup();
  for (let i = 0; i < 3; i++) {
    assert.equal(broker.acquire('tracking', HOST).owner, 'host');
    broker.hostDidLoad();
    broker.signedOut(); // before any claim
  }
  assert.equal(phase(), 'stopped');
  const { loads } = log;
  broker.acquire('tracking', HOST);
  assert.equal(log.loads, loads);
  assert.equal(broker.retry('tracking'), true);
});

test('holds a service\'s own messages through a restart, except those worthless late', () => {
  const { broker, advance, claim, boot, sent } = setup();
  broker.acquire('tracking', HOST); boot();
  broker.deliver('tracking', 'snip:captured', { png: 'a' });
  assert.equal(sent('snip:captured').length, 1);
  broker.hostGone();
  broker.deliver('tracking', 'snip:captured', { png: 'b' });
  broker.deliver('tracking', 'snip:shutter', {}, { queue: false });
  broker.deliver('tracking', 'snip:captured', { png: 'x'.repeat(65 * 1024 * 1024) });
  advance(500); broker.hostDidLoad(); claim(); advance(0);
  assert.deepEqual(sent('snip:captured').map((p) => p.png), ['a', 'b']);
  assert.equal(sent('snip:shutter').length, 0);
});

test('status says when a page-owned service is held', () => {
  const { broker } = setup();
  broker.acquire('tracking', PAGE);
  broker.report('tracking', { hold: true });
  assert.equal(broker.status().services.tracking.hold, true);
});
