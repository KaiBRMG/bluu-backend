import { anchorSeconds, formatClock } from '@/components/frame/headerTimerMath';

const A = (over: Partial<Parameters<typeof anchorSeconds>[0]>) => ({
  state: 'working' as const, mode: 'count-up' as const, baseSeconds: 100, anchorMs: 1_000_000, ...over,
});

describe('anchorSeconds', () => {
  it('counts up from the base', () => {
    expect(anchorSeconds(A({}), 1_000_000)).toBe(100);
    expect(anchorSeconds(A({}), 1_000_000 + 65_900)).toBe(165);
  });
  it('counts down and stops at zero', () => {
    const b = A({ state: 'on-break', mode: 'count-down', baseSeconds: 30 });
    expect(anchorSeconds(b, 1_000_000 + 10_000)).toBe(20);
    expect(anchorSeconds(b, 1_000_000 + 99_000)).toBe(0);
  });
  it('holds a frozen clock still', () => {
    expect(anchorSeconds(A({ state: 'idle', mode: 'frozen', anchorMs: null }), 9_999_999)).toBe(100);
  });
  it('never goes backwards when the clock is behind the anchor', () => {
    expect(anchorSeconds(A({}), 1_000_000 - 5_000)).toBe(100);
  });
});

describe('formatClock', () => {
  it('pads hours, minutes and seconds', () => {
    expect(formatClock(0)).toBe('00:00:00');
    expect(formatClock(3661)).toBe('01:01:01');
    expect(formatClock(100 * 3600)).toBe('100:00:00');
  });
});
