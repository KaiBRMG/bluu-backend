/**
 * Tracking in the desktop service host: the figures a page derives from the
 * published anchor must be the engine's own, and the rollout switch must never
 * include anyone it does not name.
 */
import { computeBreakAllowance, deriveClock } from '@/contexts/time-tracking/clock';
import { resumeSessionIdOf } from '@/contexts/time-tracking/protocol';
import { SHELL_SERVICES, resolveShellConfigFor } from '@/lib/shellServicesConfig';
import type { TimerAnchor } from '@/contexts/time-tracking/types';

const T = 1_800_000_000_000;
const anchor = (over: Partial<TimerAnchor> = {}): TimerAnchor => ({
  state: 'working', mode: 'count-up', baseSeconds: 600, anchorMs: T,
  workedBaseSeconds: 600, breakUsedBaseSeconds: 300, clockInMs: T - 900_000, ...over,
});

describe('deriveClock', () => {
  it('counts work up and leaves the break figures alone', () => {
    expect(deriveClock('working', anchor(), T + 60_500)).toEqual({
      elapsedSeconds: 660, breakRemainingSeconds: null, breakUsedSeconds: 300, breakAllowanceSeconds: 2700,
    });
  });
  it('unlocks the second break 8 hours after clock-in, whatever was worked', () => {
    // Only 10 minutes worked: breaks, idle and pauses must not push it back.
    const a = anchor({ clockInMs: T - 8 * 3600_000 + 1000 });
    expect(deriveClock('working', a, T).breakAllowanceSeconds).toBe(2700);
    expect(deriveClock('working', a, T + 1000).breakAllowanceSeconds).toBe(5400);
    expect(computeBreakAllowance(T, T + 12 * 3600_000)).toBe(5400);
    expect(computeBreakAllowance(T, T + 16 * 3600_000)).toBe(8100);
    expect(computeBreakAllowance(null, T)).toBe(2700);
  });
  it('keeps the allowance a break started with when it runs past 8 hours', () => {
    const a = anchor({ state: 'on-break', mode: 'count-down', baseSeconds: 2400, clockInMs: T - 8 * 3600_000 + 1000 });
    expect(deriveClock('on-break', a, T + 60_000)).toMatchObject({ breakRemainingSeconds: 2340, breakAllowanceSeconds: 2700 });
  });
  it('counts a break down while worked time stands still', () => {
    const a = anchor({ state: 'on-break', mode: 'count-down', baseSeconds: 2400 });
    expect(deriveClock('on-break', a, T + 100_000)).toEqual({
      elapsedSeconds: 600, breakRemainingSeconds: 2300, breakUsedSeconds: 400, breakAllowanceSeconds: 2700,
    });
  });
  it('holds idle and paused still', () => {
    for (const state of ['idle', 'paused'] as const) {
      const a = anchor({ state, mode: 'frozen', anchorMs: null });
      expect(deriveClock(state, a, T + 9e6).elapsedSeconds).toBe(600);
    }
  });
  it('is zero when clocked out', () => {
    expect(deriveClock('clocked-out', null, T).elapsedSeconds).toBe(0);
  });
});

describe('resumeSessionIdOf', () => {
  it('reads only its own shape', () => {
    expect(resumeSessionIdOf({ sessionId: 's1' })).toBe('s1');
    for (const bad of [null, undefined, 's1', {}, { sessionId: 4 }]) expect(resumeSessionIdOf(bad)).toBeNull();
  });
});

describe('shell services switch', () => {
  const cohort = { tracking: { allUsers: false, uids: ['u1'], groups: ['CA'] } };
  // Never the live lists: those change with every step of the rollout.
  const nobody = { allUsers: false, uids: [], groups: [] };
  it('matches a uid or a group, and nobody unidentified', () => {
    expect(resolveShellConfigFor({ uid: 'u1', groups: [] }, cohort).services.tracking).toBe(true);
    expect(resolveShellConfigFor({ uid: 'u2', groups: ['CA'] }, cohort).services.tracking).toBe(true);
    expect(resolveShellConfigFor({ uid: 'u2', groups: ['SMM'] }, cohort).services.tracking).toBe(false);
    expect(resolveShellConfigFor(null, cohort).services.tracking).toBe(false);
    expect(resolveShellConfigFor({ uid: 'u1', groups: [] }, cohort, nobody)).toMatchObject({ sidebar: false, maxTabs: 1 });
  });

  it('gives someone with tabs the sidebar and every hosted service', () => {
    const config = resolveShellConfigFor({ uid: 'u1', groups: [] }, SHELL_SERVICES, { allUsers: false, uids: ['u1'], groups: [] });
    expect(config).toMatchObject({ sidebar: true, maxTabs: 10 });
    expect(Object.values(config.services).every(Boolean)).toBe(true);
  });
});
