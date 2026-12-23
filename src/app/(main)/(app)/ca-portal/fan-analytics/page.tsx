'use client';

import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { Chip, Skeleton, Tabs } from '@heroui/react';
import { BasisTag, Fact, KpiTile, ReportSection } from '@/components/analytics/analyticsUi';
import { LoadError } from '@/components/states/LoadError';
import { CreatorCombobox } from '@/components/analytics/CreatorCombobox';
import { SaleKindLegend } from '@/components/analytics/SalesBoard';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { FanDirectory, type DirectoryState } from '@/components/fans/FanDirectory';
import { FanList } from '@/components/fans/FanList';
import { Segmented } from '@/components/filters/Segmented';
import { SyncFreshness } from '@/components/onlymonster/SyncFreshness';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAnalytics } from '@/hooks/useAnalytics';
import { formatCount, formatShare } from '@/lib/analytics/analyticsFormat';
import {
  FAN_DIRECTORY_FILTERS, FAN_DIRECTORY_SORTS, FAN_PERIODS,
  type AcquisitionRow, type FanAnalytics, type FanPeriod,
} from '@/lib/analytics/analyticsTypes';
import { SEQUENTIAL_COLOR } from '@/lib/analytics/chartColors';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';

/**
 * Fan Analytics — `/ca-portal/fan-analytics`, a Report with an Index tab.
 *
 * An agent asks "who should I be messaging?"; an admin asks "how healthy is each
 * creator's fan base, and where do good fans come from?". **Worth a message**
 * leads: people who spent recently and then went quiet. **All fans** is the fan
 * base itself, and every fan opens their own report (`[fanKey]/`). Agents see
 * the creators they are rostered on this month; the server enforces it (D9).
 */

const PERIOD_LABEL: Record<FanPeriod, string> = {
  month: 'This month', 'prev-month': 'Last month', '3m': '3 months', lifetime: 'Lifetime',
};
const LINKS_SHOWN = 50;

type View = 'insights' | 'fans';

function readUrl(): DirectoryState & { view: View; period: FanPeriod; creatorId: string | null } {
  const p = readUrlParams();
  return {
    view: p.get('view') === 'fans' ? 'fans' : 'insights',
    period: FAN_PERIODS.find(v => v === p.get('period')) ?? 'month',
    creatorId: p.get('creator'),
    q: p.get('q') ?? '',
    filter: FAN_DIRECTORY_FILTERS.find(v => v === p.get('show')) ?? 'all',
    sort: FAN_DIRECTORY_SORTS.find(v => v === p.get('sort')) ?? 'spend',
  };
}

export default function FanAnalyticsPage() {
  const [state, setState] = useState(readUrl);
  const { view, period, creatorId, q, filter, sort } = state;
  const set = (next: Partial<typeof state>) => setState(prev => ({ ...prev, ...next }));

  useEffect(() => {
    const params = new URLSearchParams();
    if (view !== 'insights') params.set('view', view);
    if (period !== 'month') params.set('period', period);
    if (creatorId) params.set('creator', creatorId);
    if (q) params.set('q', q);
    if (filter !== 'all') params.set('show', filter);
    if (sort !== 'spend') params.set('sort', sort);
    writeUrlParams(params);
  }, [view, period, creatorId, q, filter, sort]);

  // The last answer stays only for the creator picker's scope while a new one loads.
  const { data, loading, error, reload } = useAnalytics<FanAnalytics>(
    `/api/analytics/fans?period=${period}${creatorId ? `&creatorId=${encodeURIComponent(creatorId)}` : ''}`,
    { keepPrevious: true },
  );

  let insights;
  if (error && !loading) {
    insights = <LoadError message={error} onRetry={() => reload(true)} />;
  } else if (loading || !data) {
    insights = (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading fan insights">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    );
  } else if (data.scope.length === 0) {
    insights = <p className="text-sm text-muted">You&apos;re not rostered on any creator this month.</p>;
  } else {
    insights = <Insights data={data} />;
  }

  return (
    <Tabs selectedKey={view} onSelectionChange={key => set({ view: key as View })}>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs.ListContainer className="w-fit">
          <Tabs.List aria-label="Fan Analytics views">
            <Tabs.Tab id="insights">Insights<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="fans">All fans<Tabs.Indicator /></Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        {data && (data.scope.length > 1 || creatorId) && (
          <CreatorCombobox
            value={creatorId}
            onChange={next => set({ creatorId: next })}
            allowedIds={data.scope}
            allLabel={data.acquisition ? 'All creators' : 'All my creators'}
          />
        )}
        {view === 'insights' && (
          <Segmented
            aria-label="Period"
            value={period}
            options={FAN_PERIODS.map(value => ({ value, label: PERIOD_LABEL[value] }))}
            onChange={next => set({ period: next })}
          />
        )}
        <SyncFreshness className="ml-auto" />
      </div>
      <Tabs.Panel id="insights" className="flex flex-col gap-4 pt-4">{insights}</Tabs.Panel>
      <Tabs.Panel id="fans" className="pt-4">
        <FanDirectory creatorId={creatorId} q={q} filter={filter} sort={sort} onChange={set} />
      </Tabs.Panel>
    </Tabs>
  );
}

function Insights({ data }: { data: FanAnalytics }) {
  const [lifetimeTop, setLifetimeTop] = useState(false);
  const { kpis, atRisk, atRiskRule, subscribers } = data;
  const topSpenders = lifetimeTop ? [...data.topSpenders].sort((a, b) => b.lifetimeSpend - a.lifetimeSpend) : data.topSpenders;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label="Spenders" value={formatCount(kpis.spenders)} meta={`${formatUsd(kpis.revenue)} gross in the period`} />
        <KpiTile label="Revenue per spender" basis="gross" value={kpis.revenuePerSpender === null ? '—' : formatUsd(kpis.revenuePerSpender)} />
        <KpiTile label="Whale share" value={formatShare(kpis.whaleShare)} meta="Of revenue, from the top 10% of spenders" />
        <KpiTile label="Trial → paying" value={formatShare(kpis.trialConversion)} meta={`of ${pluralise(kpis.trialFans, 'trial fan')}`} />
      </div>

      <ReportSection
        title="Worth a message"
        basis="gross"
        note={`Spent in the last ${atRiskRule.windowDays} days, nothing in the last ${atRiskRule.quietDays}. Biggest spenders first.`}
        action={atRisk.length > 0 && <Chip size="sm" variant="soft" color="warning" className="tabular-nums">{pluralise(atRisk.length, 'fan')}</Chip>}
      >
        {atRisk.length === 0 ? <p className="text-sm text-muted">No spender has gone quiet.</p> : <FanList fans={atRisk} mode="at-risk" />}
      </ReportSection>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <ReportSection
          title="Top spenders"
          basis="gross"
          note={<SaleKindLegend />}
          action={
            <Segmented
              size="sm"
              aria-label="Top spenders over"
              value={lifetimeTop ? 'lifetime' : 'period'}
              options={[{ value: 'period', label: 'Period' }, { value: 'lifetime', label: 'Lifetime' }]}
              onChange={next => setLifetimeTop(next === 'lifetime')}
            />
          }
        >
          {topSpenders.length === 0
            ? <p className="text-sm text-muted">No purchases in this period.</p>
            : <FanList fans={topSpenders} mode={lifetimeTop ? 'lifetime' : 'period'} />}
        </ReportSection>

        <div className="flex min-w-0 flex-col gap-4">
          <ReportSection title="Spend distribution" note="Spenders by what they spent (gross) in the period.">
            <ChartFrame label="Number of spenders by amount spent" className="h-52">
              <BarChart data={data.distribution} margin={{ left: 4, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis {...AXIS} dataKey="label" />
                <YAxis {...AXIS} width={32} allowDecimals={false} />
                <Tooltip
                  content={props => (
                    <ChartTooltip
                      {...props}
                      formatLabel={label => `${label}: ${formatUsd(data.distribution.find(b => b.label === label)?.revenue ?? 0)} in total`}
                      formatValue={formatCount}
                    />
                  )}
                />
                <Bar dataKey="fans" name="Spenders" fill={SEQUENTIAL_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartFrame>
            <ul className="sr-only">
              {data.distribution.map(b => <li key={b.label}>{b.label}: {b.fans} spenders, {formatUsd(b.revenue)}</li>)}
            </ul>
          </ReportSection>
          <ReportSection title="New subscribers" note="In the period, from OnlyFans subscription events.">
            <dl className="grid grid-cols-3 gap-4">
              <Fact label="New" value={formatCount(subscribers.new)} />
              <Fact label="Returning" value={formatCount(subscribers.returning)} />
              <Fact label="Free trial" value={formatCount(subscribers.trial)} />
            </dl>
          </ReportSection>
        </div>
      </div>

      {data.acquisition && <Acquisition links={data.acquisition} />}
    </>
  );
}

/** `ca-admin` only: the server sends `null` to anyone else. */
function Acquisition({ links }: { links: AcquisitionRow[] }) {
  return (
    <ReportSection
      title="Where good fans come from"
      note="Tracking and free-trial links from BuddyX’s archive, up to 5 Nov 2026. OnlyMonster has no link figures. ROI is profit over cost, so a free link has none."
    >
      {links.length === 0 ? (
        <p className="text-sm text-muted">No links on record.</p>
      ) : (
        <PlainTable aria-label="Acquisition links" className="[&_table]:min-w-3xl">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Link</th>
              <th scope="col" className="table__column">Creator</th>
              <th scope="col" className="table__column text-right">Fans</th>
              <th scope="col" className="table__column text-right"><span className="inline-flex items-center gap-1.5">Revenue <BasisTag basis="reported" /></span></th>
              <th scope="col" className="table__column text-right">Per fan</th>
              <th scope="col" className="table__column text-right">Cost</th>
              <th scope="col" className="table__column text-right">ROI</th>
            </tr>
          </thead>
          <tbody className="table__body">
            {links.slice(0, LINKS_SHOWN).map(l => (
              <tr key={`${l.creatorId}-${l.linkId}`} className="table__row">
                <td className="table__cell max-w-64">
                  <span className="block truncate">{l.name ?? l.linkId}</span>
                  <span className="text-xs text-muted">{l.kind === 'free-trial' ? 'Free trial' : 'Tracking'}</span>
                </td>
                <td className="table__cell">{l.creatorId ? <CreatorChip creatorId={l.creatorId} size="xs" /> : '—'}</td>
                <td className="table__cell text-right tabular-nums">{formatCount(l.fans)}</td>
                <td className="table__cell text-right tabular-nums">{formatUsd(l.revenue)}</td>
                <td className="table__cell text-right tabular-nums">{l.revenuePerFan === null ? '—' : formatUsd(l.revenuePerFan)}</td>
                <td className="table__cell text-right tabular-nums">{l.cost > 0 ? formatUsd(l.cost) : '—'}</td>
                <td className="table__cell text-right tabular-nums">{l.roi === null ? '—' : `${Math.round(l.roi * 100)}%`}</td>
              </tr>
            ))}
          </tbody>
        </PlainTable>
      )}
    </ReportSection>
  );
}
