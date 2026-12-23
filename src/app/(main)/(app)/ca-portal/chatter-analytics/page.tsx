'use client';

import { useMemo } from 'react';
import { Skeleton } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { Fact, KpiTile, LEDGER_PPV_ATTRIBUTION, LEDGER_TIPS_ATTRIBUTION, ReportSection } from '@/components/analytics/analyticsUi';
import { LoadError } from '@/components/states/LoadError';
import { chatterAnalyticsUrl, chatterReportHref, useChatterPeriod } from '@/components/analytics/chatterPeriods';
import { FlagList } from '@/components/analytics/integrityUi';
import { PeriodPicker } from '@/components/analytics/PeriodPicker';
import { DailySalesChart, SaleKindLegend, SalesBoard, TeamSalesBand, formatDayRange } from '@/components/analytics/SalesBoard';
import { SyncFreshness } from '@/components/onlymonster/SyncFreshness';
import { useAnalytics } from '@/hooks/useAnalytics';
import { formatCount, formatRate } from '@/lib/analytics/analyticsFormat';
import { BOARD_RATE_MAX_DAYS, type ChatterAnalytics, type IntegrityFlag } from '@/lib/analytics/analyticsTypes';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatUsd } from '@/lib/salary/salaryFormat';

/**
 * Chatter Analytics — `/ca-portal/chatter-analytics`.
 *
 * **Sales first.** The page answers "who sold what?" for everyone who opens
 * it: the team's money for the period, then every agent on one named board
 * ranked by gross, then the viewer's own figures. An admin also gets each row
 * as a link to that agent's report (`./[uid]`) and, last, the integrity flags.
 *
 * Coverage (BuddyX online ÷ clocked) led this page until 2026-10-14 and was
 * retired: BuddyX online time always matched clocked time, so it said nothing.
 *
 * The board is named for agents too, but carries **sales only** — the server
 * sends `SalesBoardRow`, never a colleague's activity or integrity. Flags are
 * admin only. Display only: nothing on this page changes worked time or pay.
 */

export default function ChatterAnalyticsPage() {
  const { period, from, to, picker } = useChatterPeriod();
  const url = chatterAnalyticsUrl('/api/analytics/chatters', period, from, to);
  const { data, loading, error, reload } = useAnalytics<ChatterAnalytics>(url);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <PeriodPicker {...picker(data)} />
        <span className="text-sm text-muted">Gross: what fans paid, as on the Sales Report</span>
        <SyncFreshness className="ml-auto" />
      </div>

      {!url ? (
        <p className="text-sm text-muted">The end date must be on or after the start date.</p>
      ) : data ? (
        <ChatterBody data={data} hrefFor={uid => chatterReportHref(uid, data.period, from, to)} />
      ) : error && !loading ? (
        <LoadError message={error} onRetry={() => reload(true)} />
      ) : (
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading sales">
          <Skeleton className="h-60 rounded-3xl" />
          <Skeleton className="h-96 rounded-3xl" />
        </div>
      )}
    </div>
  );
}

function ChatterBody({ data, hrefFor }: { data: ChatterAnalytics; hrefFor: (uid: string) => string }) {
  const { user } = useAuth();
  const viewerUid = user?.uid ?? null;
  const { me, isAdmin } = data;
  const flags = useMemo(() => data.flags ?? [], [data.flags]);
  const flagsByUid = useMemo(() => {
    const map = new Map<string, IntegrityFlag[]>();
    for (const f of flags) map.set(f.uid, [...(map.get(f.uid) ?? []), f]);
    return map;
  }, [flags]);
  const placed = data.board.filter(r => r.uid);
  const myPlace = placed.findIndex(r => r.uid === viewerUid);
  const myRow = myPlace >= 0 ? placed[myPlace] : null;
  const ratesShown = data.board.some(r => r.clockedMs !== null);
  const boardNotes = [
    isAdmin && 'Open an agent for their sales by account and by shift.',
    data.team.prev && `Change is against ${formatDayRange(data.team.prev.from, data.team.prev.to)}.`,
    !ratesShown && `Sales per hour are only worked out for up to ${Math.floor(BOARD_RATE_MAX_DAYS / 30)} months.`,
  ].filter(Boolean).join(' ');

  return (
    <>
      <TeamSalesBand team={data.team} />

      <section aria-labelledby="board" className="flex flex-col gap-3">
        <div>
          <h2 id="board" className="text-base font-medium">Every agent, by sales</h2>
          {boardNotes && <p className="text-sm text-muted">{boardNotes}</p>}
        </div>
        <SalesBoard
          rows={data.board}
          viewerUid={viewerUid}
          flagsByUid={isAdmin ? flagsByUid : undefined}
          hrefFor={isAdmin ? hrefFor : undefined}
          ratesShown={ratesShown}
        />
      </section>

      {(me || !isAdmin) && (
        <section aria-labelledby="mine" className="flex flex-col gap-4">
          <h2 id="mine" className="text-base font-medium">Your figures</h2>

          {me ? (
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <KpiTile
                label="Your place"
                value={myRow ? `#${myPlace + 1}` : '—'}
                meta={myRow ? `of ${placed.length}${myRow.grossPerHour !== null ? ` · ${formatUsd(myRow.grossPerHour)} per clocked hour` : ''}` : undefined}
              />
              <KpiTile label="PPV revenue" basis="gross" tip={LEDGER_PPV_ATTRIBUTION} value={formatUsd(me.ppvGross)} meta={`${formatCount(me.ppvSales)} sold`} />
              <KpiTile label="Tips" basis="gross" tip={LEDGER_TIPS_ATTRIBUTION} value={formatUsd(me.tipsGross)} meta={`${formatCount(me.tipsCount)} tips`} />
              <KpiTile label="Unlock rate" value={formatRate(me.unlockRate, 1)} meta={`${formatCount(me.ppvsSent)} PPVs sent`} />
            </div>
          ) : (
            <p className="text-sm text-muted">
              You have no sales or messages in this period. If you did chat, ask an admin to check that your OnlyMonster account is linked.
            </p>
          )}

          {data.from < data.activityFrom && (
            <p className="text-sm text-muted">
              Sales cover the whole period. Messages and unlock rate start on {formatDayLabelWithWeekday(data.activityFrom)}
              {data.to < data.activityFrom ? ', so this period has none' : ' and cover only the days since'}.
            </p>
          )}

          {me && (
            <div className="grid gap-4 xl:grid-cols-2">
              {data.daily.length > 0 && (
                <ReportSection title="Your sales by day" basis="gross" action={<SaleKindLegend />}>
                  <DailySalesChart daily={data.daily} />
                </ReportSection>
              )}
              <ReportSection title="Your messaging">
                <dl className="grid grid-cols-2 gap-x-8 gap-y-4">
                  <Fact label="Fans chatted" value={formatCount(me.fansChatted)} />
                  <Fact label="Messages" value={formatCount(me.totalMessages)} />
                  <Fact label="PPVs sent → unlocked" value={`${formatCount(me.ppvsSent)} → ${formatCount(me.ppvsUnlocked)}`} meta={formatRate(me.unlockRate, 1)} />
                  <Fact
                    label="Mass messages"
                    value={formatCount(data.mass.count)}
                    meta={`${data.mass.avgPrice !== null ? `Average list price ${formatUsd(data.mass.avgPrice)}` : 'All free'} · ${data.mass.unsent} unsent`}
                  />
                </dl>
              </ReportSection>
            </div>
          )}
        </section>
      )}

      {isAdmin && (
        <ReportSection title="What needs a look" note="Leads, not verdicts. Each opens the report with the minutes behind it.">
          <FlagList
            flags={flags}
            withNames
            hrefFor={f => hrefFor(f.uid)}
            cleanLine={`${placed.length} ${placed.length === 1 ? 'agent' : 'agents'}, no flags this period.`}
          />
        </ReportSection>
      )}
    </>
  );
}
