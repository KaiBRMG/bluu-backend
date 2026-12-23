/**
 * One request for every page open on this machine. With several tabs each is a
 * full copy of the app, and a clock-out reaches all of them at once: without
 * this, each would ask the server the same question (rule 9i).
 *
 * Answers are held in memory and passed between the pages; nothing is stored.
 */

interface Answer { at: number; value: unknown } // `at` = when it was asked for

type Message =
  | { type: 'ask'; key: string }
  | { type: 'answer'; key: string; answer: Answer };

/** How long to wait for another page to say it already knows. */
const REPLY_WAIT_MS = 200;
/** A request that hangs in one page must not hold up the others for longer. */
const LOCK_WAIT_MS = 15_000;

/** For a question every page asks at the same moment, such as at a clock-out. */
export const TAB_SHARE_MS = 60_000;

const answers = new Map<string, Answer>();
const waiting = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function openChannel(): BroadcastChannel {
  if (channel) return channel;
  const opened = new BroadcastChannel('bluu:tab-requests');
  opened.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === 'ask') {
      const answer = answers.get(data.key);
      if (answer) opened.postMessage({ type: 'answer', key: data.key, answer } satisfies Message);
    } else {
      keep(data.key, data.answer);
      waiting.forEach(check => check());
    }
  };
  channel = opened;
  return opened;
}

function keep(key: string, answer: Answer) {
  const held = answers.get(key);
  if (!held || answer.at > held.at) answers.set(key, answer);
}

function fresh(key: string, maxAgeMs: number): Answer | undefined {
  const answer = answers.get(key);
  return answer && Date.now() - answer.at < maxAgeMs ? answer : undefined;
}

function askOtherTabs(key: string, maxAgeMs: number): Promise<Answer | undefined> {
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      waiting.delete(check);
      resolve(fresh(key, maxAgeMs));
    };
    const check = () => { if (fresh(key, maxAgeMs)) finish(); };
    const timer = setTimeout(finish, REPLY_WAIT_MS);
    waiting.add(check);
    openChannel().postMessage({ type: 'ask', key } satisfies Message);
  });
}

/**
 * `ask`, unless a page on this machine had the answer less than `maxAgeMs` ago.
 * `ask` returns null when it failed: a failure is never shared. **Put the uid in
 * the key of anything that depends on who is asking.** `maxAgeMs: 0` always asks,
 * and still tells the others.
 */
export async function askOncePerMachine<T>(
  key: string,
  maxAgeMs: number,
  ask: () => Promise<T | null>,
): Promise<T | null> {
  if (typeof BroadcastChannel === 'undefined' || typeof navigator === 'undefined' || !navigator.locks) return ask();

  const askAndTell = async () => {
    const at = Date.now();
    const value = await ask();
    if (value !== null) {
      const answer: Answer = { at, value };
      keep(key, answer);
      openChannel().postMessage({ type: 'answer', key, answer } satisfies Message);
    }
    return value;
  };
  if (maxAgeMs <= 0) return askAndTell();

  let started = false;
  try {
    return await navigator.locks.request(`bluu:ask:${key}`, { signal: AbortSignal.timeout(LOCK_WAIT_MS) }, async () => {
      started = true;
      const known = fresh(key, maxAgeMs) ?? await askOtherTabs(key, maxAgeMs);
      return known ? (known.value as T) : askAndTell();
    });
  } catch (error) {
    if (started) throw error; // `ask` itself failed
    return ask(); // waited too long for another page
  }
}
