'use client';

import { useEffect, useState } from 'react';
import { addDays, endOfMonth, format, startOfMonth, subMonths } from 'date-fns';
import { Skeleton } from '@heroui/react';
import { LoadError } from '@/components/analytics/analyticsUi';
import { monthName, PeriodPicker } from '@/components/analytics/PeriodPicker';
import { Segmented } from '@/components/filters/Segmented';
import { SyncFreshness } from '@/components/onlymonster/SyncFreshness';
import { useAnalytics } from '@/hooks/useAnalytics';
import type { MoneyBasis } from '@/lib/analytics/analyticsFormat';
import type { CreatorAnalytics } from '@/lib/analytics/analyticsTypes';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { AllCreators, CreatorDetail } from './components/CreatorEarnings';

/**
 * Creator Earnings — `/creator-portal/onlyfans-analytics` (internal only).
 *
 * "Where does each creator's money come from, and which acquisition spend
 * works?" **Everyone first**: the period's figures and one card per creator;
 * choosing a card scopes everything below it. The history runs back to October
 * 2025 as one series — Infloww's import, then BuddyX's archive, then OnlyMonster
 * — and the cutover is drawn where OnlyMonster begins.
 *
 * **Gross / net opens on net**, the figure OnlyFans' own statements show, so the
 * page reconciles with them by default. Every earnings figure follows it (net =
 * summed gross × 0.8, derived here — the response stays gross) and says which it
 * is. Percentages, shares and the source mix are the same at either basis. Link
 * revenue does not follow it: the archived BuddyX figures never said which basis.
 */

type Preset = 'mtd' | 'prev-month' | 'month-2' | '3m' | '6m' | '12m';
const PRESETS: Preset[] = ['mtd', 'prev-month', 'month-2', '3m', '6m', '12m'];

const presetLabel = (preset: Preset, now: Date): string => ({
  mtd: monthName(0, now),
  'prev-month': monthName(1, now),
  'month-2': monthName(2, now),
  '3m': 'Last 3 months',
  '6m': 'Last 6 months',
  '12m': 'Last year',
})[preset];

/** A preset's days: whole calendar months, or a rolling window through today. */
function presetRange(preset: Preset, today: Date): { from: string; to: string } {
  const days = (from: Date, to: Date) => ({ from: format(from, 'yyyy-MM-dd'), to: format(to, 'yyyy-MM-dd') });
  const month = (back: number) => days(startOfMonth(subMonths(today, back)), endOfMonth(subMonths(today, back)));
  const rolling = (months: number) => days(addDays(subMonths(today, months), 1), today);
  switch (preset) {
    case 'mtd': return days(startOfMonth(today), today);
    case 'prev-month': return month(1);
    case 'month-2': return month(2);
    case '3m': return rolling(3);
    case '6m': return rolling(6);
    case '12m': return rolling(12);
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `?period=3m` or `?from=…&to=…`, plus `&creator=` and `&basis=gross`. */
function parseUrl() {
  const params = readUrlParams();
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  return {
    custom: DAY.test(from) && DAY.test(to) ? { from, to } : null,
    preset: PRESETS.find(p => p === params.get('period')) ?? 'mtd',
    creatorId: params.get('creator'),
    basis: (params.get('basis') === 'gross' ? 'gross' : 'net') as MoneyBasis,
  };
}

export default function CreatorEarningsPage() {
  const [{ custom, preset, creatorId, basis }, setState] = useState(parseUrl);
  const patch = (next: Partial<ReturnType<typeof parseUrl>>) => setState(prev => ({ ...prev, ...next }));

  useEffect(() => {
    const params = new URLSearchParams(custom ?? (preset === 'mtd' ? {} : { period: preset }));
    if (creatorId) params.set('creator', creatorId);
    if (basis === 'gross') params.set('basis', basis);
    writeUrlParams(params);
  }, [custom, preset, creatorId, basis]);

  const today = new Date();
  const range = custom ?? presetRange(preset, today);
  const url = range.to >= range.from
    ? `/api/analytics/creators?from=${range.from}&to=${range.to}${creatorId ? `&creatorId=${encodeURIComponent(creatorId)}` : ''}`
    : null;
  const { data: answer, loading, error, reload } = useAnalytics<CreatorAnalytics>(url, { keepPrevious: true });
  // Choosing a creator keeps everyone's figures up; only the part below is new.
  const data = answer?.from === range.from && answer.to === range.to ? answer : null;
  const detail = data?.creatorId === creatorId ? data : null;
  const failure = error && <LoadError error={error} onRetry={() => reload(true)} />;

  let body;
  if (!url) {
    body = <p className="text-sm text-muted">The end date must be on or after the start date.</p>;
  } else if (!data) {
    body = loading || !error ? (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading earnings">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    ) : failure;
  } else {
    body = (
      <>
        <AllCreators data={data} basis={basis} selected={creatorId} onSelect={id => patch({ creatorId: id })} />
        {detail ? (
          <>
            {failure}
            <CreatorDetail data={detail} basis={basis} />
          </>
        ) : loading || !error ? (
          <Skeleton className="h-72 rounded-3xl" aria-label="Loading this creator" />
        ) : failure}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <PeriodPicker
          options={PRESETS.map(value => ({ value, label: presetLabel(value, today) }))}
          value={custom ? 'custom' : preset}
          onPresetChange={next => patch({ preset: next, custom: null })}
          from={range.from}
          to={range.to}
          onRangeChange={(from, to) => patch({ custom: { from, to } })}
        />
        <Segmented
          aria-label="Show earnings as gross or net"
          value={basis}
          options={[{ value: 'net', label: 'Net' }, { value: 'gross', label: 'Gross' }]}
          onChange={next => patch({ basis: next })}
        />
        <span className="text-sm text-muted">{basis === 'net' ? 'The creator’s 80%, as on OnlyFans statements' : 'What fans paid'}</span>
        <SyncFreshness className="ml-auto" />
      </div>
      {body}
    </div>
  );
}
