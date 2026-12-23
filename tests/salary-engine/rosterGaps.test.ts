import { rosterGaps } from '@/lib/shiftCoverage';

const H = 3_600_000;
const WEEK = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
const START = Date.parse('2026-12-21T00:00:00Z');
const LOADED = { start: START, end: START + 7 * 24 * H };

type Shift = Parameters<typeof rosterGaps>[0][number];
const shift = (fromH: number, toH: number) =>
  ({ occurrenceStart: START + fromH * H, occurrenceEnd: START + toH * H, userId: 'u', shiftId: 's', creatorIds: [] }) as unknown as Shift;

describe('rosterGaps', () => {
  it('reports the hours nobody covers', () => {
    const [mon] = rosterGaps([shift(0, 8), shift(12, 24)], WEEK, 'UTC', LOADED);
    expect(mon.gaps).toEqual([{ start: START + 8 * H, end: START + 12 * H }]);
    expect(mon.unknown).toEqual([]);
  });

  it('has no gaps when shifts meet or overlap across midnight', () => {
    const days = rosterGaps([shift(0, 30), shift(29, 168)], WEEK, 'UTC', LOADED);
    expect(days.every(d => d.gaps.length === 0 && d.unknown.length === 0)).toBe(true);
  });

  it('never calls the unread edge of the week a gap', () => {
    // UTC+2: local Monday starts two hours before the loaded week does.
    const ahead = rosterGaps([], WEEK, 'Africa/Harare', LOADED);
    expect(ahead[0].unknown).toEqual([{ start: START - 2 * H, end: START }]);
    expect(ahead[0].gaps).toEqual([{ start: START, end: START + 22 * H }]);
    // UTC-5: local Sunday ends five hours after it.
    const behind = rosterGaps([], WEEK, 'America/New_York', LOADED);
    expect(behind[6].unknown).toEqual([{ start: LOADED.end, end: LOADED.end + 5 * H }]);
  });
});
