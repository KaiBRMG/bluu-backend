/**
 * One request for every open tab (src/lib/tabRequests.ts, rule 9i). Each "tab"
 * here is its own copy of the module, joined by the real BroadcastChannel and
 * the real lock manager, as separate pages are.
 */

type Tab = typeof import('@/lib/tabRequests');

const realLocks = navigator.locks;
const RealChannel = globalThis.BroadcastChannel;
const open: BroadcastChannel[] = []; // an open channel keeps Jest from exiting
globalThis.BroadcastChannel = class extends RealChannel {
  constructor(name: string) { super(name); open.push(this); }
};
let testNo = 0;
let key = '';

function openTab(): Tab {
  let tab!: Tab;
  jest.isolateModules(() => { tab = require('@/lib/tabRequests') as Tab; });
  return tab;
}
const openTabs = (n: number) => Array.from({ length: n }, openTab);

beforeEach(() => { key = `question-${++testNo}`; });
afterEach(() => {
  jest.restoreAllMocks();
  open.splice(0).forEach(channel => channel.close());
  Object.defineProperty(navigator, 'locks', { value: realLocks, configurable: true });
});

const slowly = <T,>(value: T) => jest.fn(async () => {
  await new Promise(resolve => setTimeout(resolve, 20));
  return value;
});

it('asks once when ten tabs ask at the same moment', async () => {
  const ask = slowly('v2');
  const heard = await Promise.all(openTabs(10).map(tab => tab.askOncePerMachine(key, 60_000, ask)));
  expect(heard).toEqual(Array(10).fill('v2'));
  expect(ask).toHaveBeenCalledTimes(1);
});

it('a tab opened later is told by one that knows', async () => {
  const ask = slowly('v2');
  await openTab().askOncePerMachine(key, 60_000, ask);
  expect(await openTab().askOncePerMachine(key, 60_000, ask)).toBe('v2');
  expect(ask).toHaveBeenCalledTimes(1);
});

it('asks again once the answer is too old', async () => {
  const [a, b] = openTabs(2);
  const ask = slowly('v2');
  await a.askOncePerMachine(key, 60_000, ask);
  const later = Date.now() + 61_000;
  jest.spyOn(Date, 'now').mockReturnValue(later);
  await b.askOncePerMachine(key, 60_000, ask);
  expect(ask).toHaveBeenCalledTimes(2);
});

it('a first check asks for itself and tells the others', async () => {
  const [a, b] = openTabs(2);
  await a.askOncePerMachine(key, 60_000, slowly('old'));
  expect(await b.askOncePerMachine(key, 0, slowly('new'))).toBe('new');
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(await a.askOncePerMachine(key, 60_000, slowly('unused'))).toBe('new');
});

it('an answer asked for earlier never replaces a later one', async () => {
  const [a, b] = openTabs(2);
  let release!: (value: string) => void;
  const early = a.askOncePerMachine(key, 0, () => new Promise<string>(resolve => { release = resolve; }));
  await new Promise(resolve => setTimeout(resolve, 10));
  await b.askOncePerMachine(key, 0, slowly('new'));
  release('old');
  await early;
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(await b.askOncePerMachine(key, 60_000, slowly('unused'))).toBe('new');
});

it('shares neither a failure nor an error', async () => {
  const [a, b, c] = openTabs(3);
  expect(await a.askOncePerMachine(key, 60_000, async () => null)).toBeNull();
  await expect(b.askOncePerMachine(key, 60_000, async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  expect(await c.askOncePerMachine(key, 60_000, slowly('v2'))).toBe('v2');
});

it('keeps two people apart', async () => {
  const [a, b] = openTabs(2);
  await a.askOncePerMachine(`${key}:ann`, 60_000, slowly('for ann'));
  expect(await b.askOncePerMachine(`${key}:ben`, 60_000, slowly('for ben'))).toBe('for ben');
});

it('asks for itself when another tab holds the question too long', async () => {
  const request = jest.fn(() => Promise.reject(new DOMException('timed out', 'TimeoutError')));
  Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
  expect(await openTab().askOncePerMachine(key, 60_000, slowly('v2'))).toBe('v2');
});

it('works as before where a browser cannot share', async () => {
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
  const ask = slowly('v2');
  await Promise.all(openTabs(2).map(tab => tab.askOncePerMachine(key, 60_000, ask)));
  expect(ask).toHaveBeenCalledTimes(2);
});
