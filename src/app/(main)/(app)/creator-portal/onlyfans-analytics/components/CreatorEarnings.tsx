'use client';

import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Chip } from '@heroui/react';
// A creator card that filters the page is a toggle, not a HeroUI button.
import { ToggleButton as CardToggle } from 'react-aria-components';
import { BasisTag, Fact, KpiTile, LINK_REVENUE_NOTE, LegendSwatch, ReportSection } from '@/components/analytics/analyticsUi';
import { SourceMixBar } from '@/components/analytics/SourceMixBar';
import { AXIS, ChartFrame, ChartLegend, ChartTooltip } from '@/components/charts/Chart';
import { CreatorAvatar, CreatorChip } from '@/components/creators/CreatorChip';
import { Sparkline } from '@/components/growth/Sparkline';
import { PlainTable } from '@/components/tables/PlainTable';
import { useCreatorMap } from '@/hooks/useCreators';
import { atBasis, formatChange, formatCount, formatDuration, formatShare, type MoneyBasis } from '@/lib/analytics/analyticsFormat';
import type { CreatorAnalytics, CreatorIdentity } from '@/lib/analytics/analyticsTypes';
import { SEQUENTIAL_COLOR, SOURCE_MIX_COLORS } from '@/lib/analytics/chartColors';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatUsd } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

const LINKS_SHOWN = 12;
const MAX_LINKS = 60;

const change = (current: number, previous: number | null) => {
  const text = formatChange(current, previous);
  return text ? `${text} vs previous period` : 'No previous period to compare';
};

/**
 * How an account that is not an active Bluu creator is marked. History keeps
 * archived creators, and archived BuddyX creators Bluu could never place.
 */
const STATUS_NOTE = {
  archived: { label: 'Archived', title: 'Archived in Bluu. Shown only for periods with earnings.', color: 'default' },
  unmapped: { label: 'Not in Bluu', title: 'A creator from the BuddyX history that was never linked to a Bluu creator.', color: 'warning' },
  missing: { label: 'Deleted in Bluu', title: 'History linked to a creator that no longer exists in Bluu.', color: 'warning' },
} as const;

function AccountStatus({ identity }: { identity: CreatorIdentity | undefined }) {
  if (!identity || identity.status === 'active') return null;
  const note = STATUS_NOTE[identity.status];
  return <Chip size="sm" variant="soft" color={note.color} className="shrink-0"><span title={note.title}>{note.label}</span></Chip>;
}

/**
 * Names and faces by id. The client store holds active creators only, so a
 * non-active account's come from the response.
 */
function useNames(data: CreatorAnalytics) {
  const creators = useCreatorMap();
  const identity = (id: string) => data.identities[id] as CreatorIdentity | undefined;
  return {
    identity,
    name: (id: string | null) => (id ? identity(id)?.name ?? creators.get(id)?.stageName ?? 'Unknown creator' : 'All creators'),
    chip: (id: string) => (
      <span className="inline-flex max-w-full items-center gap-1.5">
        <CreatorChip creatorId={id} name={identity(id)?.name} photoURL={identity(id)?.photoThumb} />
        <AccountStatus identity={identity(id)} />
      </span>
    ),
  };
}

/** The period across every creator, and the cards that choose one. */
export function AllCreators({ data, basis, selected, onSelect }: {
  data: CreatorAnalytics;
  basis: MoneyBasis;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { identity, name } = useNames(data);
  const money = (gross: number) => formatUsd(atBasis(gross, basis));
  const { kpis } = data;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label="Earnings" basis={basis} value={money(kpis.earnings)} meta={change(kpis.earnings, kpis.previousEarnings)} />
        <KpiTile label="New subscribers" value={formatCount(kpis.newSubs)} meta={change(kpis.newSubs, kpis.previousNewSubs)} />
        <KpiTile
          label="Top link"
          basis="reported"
          tip={`Revenue the link brought in during this period. ${LINK_REVENUE_NOTE}`}
          value={kpis.topLink ? formatUsd(kpis.topLink.revenue) : '—'}
          meta={kpis.topLink ? `${kpis.topLink.name ?? 'Unnamed link'} · ${name(kpis.topLink.creatorId)}` : 'No link revenue synced for this period'}
        />
        <KpiTile
          label="Creators earning"
          value={String(kpis.earningCreators)}
          meta={kpis.topCreator ? `Top: ${name(kpis.topCreator.creatorId)} · ${formatShare(kpis.topCreator.share)}` : 'No earnings in this period'}
        />
      </div>

      <section aria-labelledby="creators" className="flex flex-col gap-3">
        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="creators" className="text-base font-medium">Creators</h2>
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <li className="flex items-center gap-1.5"><LegendSwatch color={SOURCE_MIX_COLORS.subs} /> Subscriptions</li>
            <li className="flex items-center gap-1.5"><LegendSwatch color={SOURCE_MIX_COLORS.tips} /> Tips</li>
            <li className="flex items-center gap-1.5"><LegendSwatch color={SOURCE_MIX_COLORS.messages} /> Messages</li>
          </ul>
          {selected && <Button size="sm" variant="tertiary" className="ml-auto" onPress={() => onSelect(null)}>Show all creators</Button>}
        </div>
        {data.roster.length === 0 && <p className="text-sm text-muted">No creator has earnings in this period.</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15.5rem),1fr))] gap-3">
          {data.roster.map(card => {
            const delta = formatChange(card.totalGross, card.previousGross);
            const who = identity(card.creatorId);
            return (
              <CardToggle
                key={card.creatorId}
                isSelected={selected === card.creatorId}
                onChange={on => onSelect(on ? card.creatorId : null)}
                className={cn(
                  'flex min-w-0 cursor-pointer flex-col gap-2 rounded-2xl border border-transparent bg-surface p-4 text-left outline-none transition-colors',
                  'hover:bg-surface-secondary data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus data-[selected]:border-accent data-[selected]:bg-accent-soft',
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <CreatorAvatar creatorId={card.creatorId} name={who?.name} photoURL={who?.photoThumb} className="size-6 text-[10px]" />
                  <span className="min-w-0 truncate text-sm font-medium">{name(card.creatorId)}</span>
                  <AccountStatus identity={who} />
                </span>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-lg font-semibold tabular-nums">
                    {money(card.totalGross)} <BasisTag basis={basis} />
                  </span>
                  <span className="text-xs tabular-nums text-muted" title="Against the previous period">
                    {delta ?? '—'}<span className="sr-only"> against the previous period</span>
                  </span>
                </span>
                <Sparkline
                  points={card.spark.flatMap(p => (p.value === null ? [] : [{ date: p.day, value: p.value }]))}
                  width={480}
                  height={28}
                  zeroBased
                  className="w-full"
                />
                <SourceMixBar subs={card.subsGross} tips={card.tipsGross} messages={card.messagesGross} />
              </CardToggle>
            );
          })}
        </div>
      </section>
    </>
  );
}

const DAY_AXIS = { ...AXIS, dataKey: 'day', minTickGap: 24, tickFormatter: (day: string) => day.slice(5) } as const;
const COUNT_AXIS = { ...AXIS, width: 32, allowDecimals: false } as const;
const MARGIN = { left: 4, right: 8, top: 8 };

/** Everything under the cards: one creator, or all of them together. */
export function CreatorDetail({ data, basis }: { data: CreatorAnalytics; basis: MoneyBasis }) {
  const { name, chip } = useNames(data);
  const [allLinks, setAllLinks] = useState(false);
  const money = (gross: number) => formatUsd(atBasis(gross, basis));
  const who = data.creatorId ? name(data.creatorId) : 'all creators';
  const showCutover = data.from < data.cutoverDay && data.to >= data.cutoverDay;
  const earlierDays = data.daily.filter(d => d.day < data.subscribersFrom);
  const part = (gross: number | null) => (gross === null ? null : atBasis(gross, basis));
  const earnings = data.daily.map(d => ({ day: d.day, subs: part(d.subsGross), tips: part(d.tipsGross), messages: part(d.messagesGross) }));

  return (
    <>
      <ReportSection
        title={`Earnings by source, ${who}`}
        basis={basis}
        note={<>Per day. A break is a day with no data, not zero.{showCutover && ' The dashed line is where OnlyMonster takes over from the earlier history.'}</>}
      >
        {earnings.length === 0 ? (
          <p className="text-sm text-muted">No earnings recorded in this period.</p>
        ) : (
          <ChartFrame label={`Earnings by source per day, ${basis}, ${who}`} className="h-72">
            <AreaChart data={earnings} margin={MARGIN}>
              <CartesianGrid vertical={false} />
              <XAxis {...DAY_AXIS} />
              <YAxis {...AXIS} width={56} tickFormatter={v => `$${v}`} />
              <Tooltip content={props => <ChartTooltip {...props} formatLabel={formatDayLabelWithWeekday} formatValue={formatUsd} />} />
              <Legend itemSorter={null} content={props => <ChartLegend {...props} />} />
              {showCutover && <ReferenceLine x={data.cutoverDay} stroke="var(--muted)" strokeDasharray="3 3" />}
              {([['subs', 'Subscriptions'], ['tips', 'Tips'], ['messages', 'Messages']] as const).map(([key, label]) => (
                <Area
                  key={key}
                  dataKey={key}
                  name={label}
                  stackId="source"
                  type="monotone"
                  stroke={SOURCE_MIX_COLORS[key]}
                  strokeWidth={2}
                  fill={SOURCE_MIX_COLORS[key]}
                  fillOpacity={0.35}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ChartFrame>
        )}
      </ReportSection>

      <div className="grid gap-4 xl:grid-cols-2">
        <ReportSection title="Subscribers" note={<>Per day.{earlierDays.length > 0 && ' Earlier days only have the number of new subscribers.'}</>}>
          {earlierDays.length > 0 && (
            <ChartFrame label="New subscribers per day, earlier history" className="h-32">
              <BarChart data={earlierDays} margin={MARGIN}>
                <XAxis {...DAY_AXIS} />
                <YAxis {...COUNT_AXIS} />
                <Tooltip content={props => <ChartTooltip {...props} formatLabel={formatDayLabelWithWeekday} formatValue={formatCount} />} />
                <Bar dataKey="newSubs" name="New subscribers" fill={SEQUENTIAL_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartFrame>
          )}
          {data.subscribers.length === 0 ? (
            <p className="text-sm text-muted">No subscribers recorded in this period.</p>
          ) : (
            <ChartFrame label="New, returning and free-trial subscribers per day" className="h-56">
              <BarChart data={data.subscribers} margin={MARGIN}>
                <CartesianGrid vertical={false} />
                <XAxis {...DAY_AXIS} />
                <YAxis {...COUNT_AXIS} />
                <Tooltip content={props => <ChartTooltip {...props} formatLabel={formatDayLabelWithWeekday} formatValue={formatCount} />} />
                <Legend itemSorter={null} content={props => <ChartLegend {...props} />} />
                {/* The surface-coloured stroke is the gap between stacked parts. */}
                <Bar dataKey="new" name="New" stackId="kind" fill={SOURCE_MIX_COLORS.messages} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} />
                <Bar dataKey="returning" name="Returning" stackId="kind" fill={SOURCE_MIX_COLORS.tips} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} />
                <Bar dataKey="trial" name="Free trial" stackId="kind" fill={SOURCE_MIX_COLORS.subs} stroke="var(--surface)" strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ChartFrame>
          )}
        </ReportSection>

        <ReportSection title="Messaging">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-4">
            <Fact label="Fans chatted" value={formatCount(data.messaging.fansChatted)} />
            <Fact label="PPVs sent → unlocked" value={`${formatCount(data.messaging.ppvsSent)} → ${formatCount(data.messaging.ppvsUnlocked)}`} />
            <Fact label="Mass messages" value={formatCount(data.mass.count)} meta={data.mass.avgPrice !== null ? `Average list price ${formatUsd(data.mass.avgPrice)}` : 'All free'} />
            <Fact label="Unsent again" value={formatShare(data.mass.unsentRate)} meta="Of mass messages" />
            {/* OnlyMonster reports an average, BuddyX a median: never one axis. */}
            <Fact label="Reply time" value={formatDuration(data.messaging.replyTimeMs)} meta="Middle of the daily averages" />
            {data.revShareGross !== null && <Fact label="Rev share owed (BuddyX)" basis={basis} value={money(data.revShareGross)} />}
          </dl>
        </ReportSection>
      </div>

      <ReportSection
        title="Links"
        note="Tracking and free-trial links by revenue, from BuddyX’s archive up to 5 Nov 2026. OnlyMonster has no link figures. ROI is profit over cost, so a free link has none."
      >
        {data.links.length === 0 ? (
          <p className="text-sm text-muted">No links recorded for {who}.</p>
        ) : (
          <>
            <PlainTable aria-label="Links by revenue" className="[&_table]:min-w-248 [&_td]:px-3 [&_th]:px-3">
              <thead className="table__header">
                <tr>
                  <th scope="col" className="table__column">Link</th>
                  <th scope="col" className="table__column">Creator</th>
                  <th scope="col" className="table__column text-right">Clicks → subs</th>
                  <th scope="col" className="table__column text-right">Subs</th>
                  <th scope="col" className="table__column text-right"><span className="inline-flex items-center gap-1.5">Revenue <BasisTag basis="reported" /></span></th>
                  <th scope="col" className="table__column text-right">Per fan</th>
                  <th scope="col" className="table__column text-right">Cost</th>
                  <th scope="col" className="table__column text-right">ROI</th>
                  <th scope="col" className="table__column text-right">Stackers</th>
                  <th scope="col" className="table__column text-right">Trend</th>
                </tr>
              </thead>
              <tbody className="table__body">
                {data.links.slice(0, allLinks ? MAX_LINKS : LINKS_SHOWN).map(link => (
                  <tr key={`${link.creatorId}-${link.linkId}`} className="table__row">
                    <td className="table__cell max-w-48">
                      <span className="block truncate" title={link.url ?? undefined}>{link.name ?? link.linkId}</span>
                      <span className="text-xs text-muted">{link.kind === 'free-trial' ? 'Free trial' : 'Tracking'}{link.archived ? ' · archived' : ''}</span>
                    </td>
                    <td className="table__cell">{link.creatorId ? chip(link.creatorId) : '—'}</td>
                    <td className="table__cell whitespace-nowrap text-right tabular-nums">
                      {link.transitions === null ? '—' : `${formatCount(link.transitions)} → ${formatCount(link.subscribers)}`}
                      {link.conversion !== null && <span className="block text-xs text-muted">{formatShare(link.conversion)}</span>}
                    </td>
                    <td className="table__cell text-right tabular-nums">{formatCount(link.subscribers)}</td>
                    <td className="table__cell text-right tabular-nums">{formatUsd(link.revenue)}</td>
                    <td className="table__cell text-right tabular-nums">{link.revenuePerFan === null ? '—' : formatUsd(link.revenuePerFan)}</td>
                    <td className="table__cell text-right tabular-nums">{link.cost > 0 ? formatUsd(link.cost) : '—'}</td>
                    <td className="table__cell text-right tabular-nums">{link.roi === null ? '—' : `${Math.round(link.roi * 100)}%`}</td>
                    <td className="table__cell text-right tabular-nums">{link.stackers === null ? '—' : formatCount(link.stackers)}</td>
                    <td className="table__cell">
                      <Sparkline points={link.spark.map(p => ({ date: p.day, value: p.value }))} width={88} height={20} zeroBased className="ml-auto" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </PlainTable>
            {data.links.length > LINKS_SHOWN && (
              <div className="flex items-center gap-3">
                <Button size="sm" variant="tertiary" onPress={() => setAllLinks(open => !open)}>
                  {allLinks ? 'Show fewer' : `Show ${Math.min(data.links.length, MAX_LINKS) - LINKS_SHOWN} more`}
                </Button>
                {allLinks && data.links.length > MAX_LINKS && (
                  <p className="text-xs text-muted">The top {MAX_LINKS} of {formatCount(data.links.length)} links.</p>
                )}
              </div>
            )}
          </>
        )}
      </ReportSection>

      {data.comparison.length > 0 && (
        <ReportSection title="Creators compared">
          <PlainTable aria-label="Creators compared">
            <thead className="table__header">
              <tr>
                <th scope="col" className="table__column">Creator</th>
                <th scope="col" className="table__column text-right"><span className="inline-flex items-center gap-1.5">Earnings <BasisTag basis={basis} /></span></th>
                <th scope="col" className="table__column text-right">Share</th>
                <th scope="col" className="table__column text-right">vs previous period</th>
              </tr>
            </thead>
            <tbody className="table__body">
              {data.comparison.map(row => (
                <tr key={row.creatorId} className="table__row">
                  <td className="table__cell">{chip(row.creatorId)}</td>
                  <td className="table__cell text-right tabular-nums">{money(row.gross)}</td>
                  <td className="table__cell text-right tabular-nums">{formatShare(row.share)}</td>
                  <td className="table__cell text-right tabular-nums text-muted">{formatChange(row.gross, row.previousGross) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </PlainTable>
        </ReportSection>
      )}
    </>
  );
}
