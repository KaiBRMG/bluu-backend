import { apiRequest } from '@/lib/clientApi';
import type { ShellConfig, ShellServiceName } from '@/lib/shellServicesConfig';

const TIMEOUT_MS = 5_000;
/** One page load asks once for all its services; a later question asks again. */
const SHARE_MS = 10_000;

let latest: { uid: string; at: number; answer: Promise<ShellConfig | null> } | null = null;

async function readShellConfig(): Promise<ShellConfig | null> {
  try {
    const res = await apiRequest('/api/shell/config', { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? ((await res.json()) as ShellConfig) : null;
  } catch {
    return null;
  }
}

/** One rollout switch for this person; `fallback` when it cannot be read in time. */
async function readSwitch<T>(uid: string, pick: (config: ShellConfig) => T, fallback: T): Promise<T> {
  if (latest?.uid !== uid || Date.now() - latest.at > SHARE_MS) {
    latest = { uid, at: Date.now(), answer: readShellConfig() };
  }
  const mine = latest;
  const config = await mine.answer;
  if (!config) {
    if (latest === mine) latest = null; // a failure is not an answer to share
    return fallback;
  }
  return pick(config);
}

export function hostPreferred(name: ShellServiceName, uid: string, fallback: boolean): Promise<boolean> {
  return readSwitch(uid, config => config.services[name] === true, fallback);
}

export function shellSidebarPreferred(uid: string, fallback: boolean): Promise<boolean> {
  return readSwitch(uid, config => config.sidebar === true, fallback);
}

/** How many tabs this person may have. Undefined when it cannot be read: the shell keeps what it has. */
export function shellTabLimit(uid: string): Promise<number | undefined> {
  return readSwitch<number | undefined>(uid, config => config.maxTabs, undefined);
}
