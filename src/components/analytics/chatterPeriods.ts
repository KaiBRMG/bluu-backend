import { useEffect, useMemo, useState } from 'react';
import { CHATTER_PERIODS, type ChatterPeriod } from '@/lib/analytics/analyticsTypes';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { monthName } from './PeriodPicker';

/**
 * The presets shared by Chatter Analytics and its per-chatter report; a custom
 * range comes from the start/end inputs beside them (`PeriodPicker`). `7d` is
 * the last seven COMPLETE days (today is still syncing) and the default.
 */
export function chatterPeriodOptions(now = new Date()): Array<{ value: Exclude<ChatterPeriod, 'custom'>; label: string }> {
  return [
    { value: '7d', label: 'Last 7 days' },
    { value: 'mtd', label: monthName(0, now) },
    { value: 'prev-month', label: monthName(1, now) },
    { value: 'month-2', label: monthName(2, now) },
    { value: '3m', label: 'Last 3 months' },
    { value: '6m', label: 'Last 6 months' },
    { value: '12m', label: 'Last year' },
  ];
}

/** `base?period=…[&from&to]`, or null for a custom range that is not complete yet. */
export function chatterAnalyticsUrl(base: string, period: ChatterPeriod, from: string | null, to: string | null): string | null {
  if (period !== 'custom') return `${base}?period=${period}`;
  if (!from || !to || to < from) return null;
  return `${base}?period=custom&from=${from}&to=${to}`;
}

/** The report page for one agent, carrying the period it was opened from. */
export function chatterReportHref(uid: string, period: ChatterPeriod, from: string | null, to: string | null): string {
  return chatterAnalyticsUrl(`/ca-portal/chatter-analytics/${encodeURIComponent(uid)}`, period, from, to)
    ?? `/ca-portal/chatter-analytics/${encodeURIComponent(uid)}?period=7d`;
}

interface PeriodState {
  period: ChatterPeriod;
  /** Only for a custom range; a preset's days are the server's to resolve. */
  from: string | null;
  to: string | null;
}

/**
 * The period both chatter pages share, kept in the address: a link from the
 * board to an agent and back stays on the days that were chosen.
 */
export function useChatterPeriod() {
  const [state, setState] = useState<PeriodState>(() => {
    const params = readUrlParams();
    const period = CHATTER_PERIODS.find(p => p === params.get('period')) ?? '7d';
    return period === 'custom' ? { period, from: params.get('from'), to: params.get('to') } : { period, from: null, to: null };
  });

  useEffect(() => {
    const query = chatterAnalyticsUrl('', state.period, state.from, state.to);
    writeUrlParams(new URLSearchParams(state.period === '7d' ? '' : query ?? ''));
  }, [state]);

  return useMemo(() => ({
    ...state,
    /** Spread onto `PeriodPicker` with the days the server answered with. */
    picker: (answer: { period: ChatterPeriod; from: string; to: string } | null) => {
      const shown = state.period === 'custom' ? state : answer?.period === state.period ? answer : null;
      return {
        // `30d` is no longer offered, but an old link still opens on it.
        options: state.period === '30d' ? [{ value: '30d' as const, label: 'Last 30 days' }, ...chatterPeriodOptions()] : chatterPeriodOptions(),
        value: state.period,
        onPresetChange: (period: Exclude<ChatterPeriod, 'custom'>) => setState({ period, from: null, to: null }),
        from: shown?.from,
        to: shown?.to,
        onRangeChange: (from: string, to: string) => setState({ period: 'custom', from, to }),
      };
    },
  }), [state]);
}
