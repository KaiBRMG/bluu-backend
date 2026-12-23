'use client';

import { memo, useState } from 'react';
import { Alert, Skeleton } from '@heroui/react';
import { ChartColumn } from 'lucide-react';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useAnalyticsData, type AnalyticsScope } from '@/hooks/useAnalyticsData';
import { AnalyticsFilterBar } from './AnalyticsFilterBar';
import { KpiRow } from './KpiRow';
import { WorkTrendChart } from './WorkTrendChart';
import { ActivityChart } from './ActivityChart';
import { AdherenceCard } from './AdherenceCard';
import { CoverageHeatmap } from './CoverageHeatmap';
import { FocusCard } from './FocusCard';
import { TimeRangePicker } from './TimeRangePicker';
import { WellbeingCard } from './WellbeingCard';
import { UserComparisonTable } from './UserComparisonTable';
import { type PresetId, type DateRange, presetRange, validateRange, formatDateShort } from './analyticsTypes';

function AnalyticsSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading analytics">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}
      </div>
      <Skeleton className="h-96 rounded-3xl" />
      <Skeleton className="h-72 rounded-3xl" />
    </div>
  );
}

export default memo(function AdminAnalytics({ lockedUserId, onOpenPerson }: {
  /** Pin the view to one person and hide the scope pickers — the person drawer's Analytics section. */
  lockedUserId?: string;
  /** Makes the By-employee rows open the person's drawer. */
  onOpenPerson?: (uid: string) => void;
}) {
  const [ownUserId, setOwnUserId] = useState<string | null>(null);
  const [ownScope, setScope] = useState<AnalyticsScope>('company');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [preset, setPreset] = useState<PresetId>('this-month');
  const [range, setRange] = useState<DateRange>(() => presetRange('this-month'));

  const scope: AnalyticsScope = lockedUserId ? 'user' : ownScope;
  const entityId = scope === 'user' ? lockedUserId ?? ownUserId : scope === 'group' ? groupId : null;
  const needsEntity = scope !== 'company' && !entityId;
  const rangeError = validateRange(range.start, range.end);

  // Passing null suppresses the request while the range is invalid, rather than
  // firing one the server would only reject.
  const { data, loading, error, refetch } = useAnalyticsData(
    scope,
    entityId,
    rangeError ? null : range.start,
    rangeError ? null : range.end,
  );

  let body;
  if (rangeError) {
    body = (
      <Alert status="warning" role="alert">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Choose another period</Alert.Title>
          <Alert.Description>{rangeError}</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  } else if (needsEntity) {
    body = (
      <PageEmptyState
        icon={ChartColumn}
        title={scope === 'user' ? 'Choose an employee' : 'Choose a group'}
        description="Their analytics appear here."
      />
    );
  } else if (error) {
    body = <LoadError message={error} onRetry={refetch} />;
  } else if (loading || !data) {
    body = <AnalyticsSkeleton />;
  } else if (data.meta.rollupCount === 0) {
    body = (
      <PageEmptyState
        icon={ChartColumn}
        title="No tracked activity"
        description={`Nothing was recorded between ${formatDateShort(range.start)} and ${formatDateShort(range.end)}.`}
      />
    );
  } else {
    const provisional = data.meta.provisionalDays;
    body = (
      <>
        <KpiRow data={data} />

        {/* Say plainly what the numbers are and are not. */}
        <p className="text-xs text-muted">
          {formatDateShort(data.range.start)} – {formatDateShort(data.range.end)} ·{' '}
          Computed nightly, so data ends yesterday · Each day is counted in that person&apos;s own timezone
          {scope === 'group' && ' · Group membership is read as it is today, not as it was then'}
          {provisional > 0 && (
            <> · <strong className="font-medium text-foreground">{provisional} day{provisional === 1 ? '' : 's'} provisional</strong>
              {' '}(a device has not yet uploaded its log — totals may rise)</>
          )}
        </p>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(24rem,100%),1fr))] gap-4">
          <WorkTrendChart series={data.series} />
          <CoverageHeatmap heatmap={data.heatmap} />
          <AdherenceCard adherence={data.adherence} />
          <WellbeingCard wellbeing={data.wellbeing} byUser={data.byUser} />
          <FocusCard focus={data.focus} />
          <ActivityChart totals={data.totals} series={data.series} />
          {/* Individual scope is one person — a comparison table of one row is noise. */}
          {scope !== 'user' && <UserComparisonTable byUser={data.byUser} onOpenPerson={onOpenPerson} />}
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {!lockedUserId && (
          <AnalyticsFilterBar
            scope={ownScope}
            onScopeChange={setScope}
            userId={ownUserId}
            onUserChange={setOwnUserId}
            groupId={groupId}
            onGroupChange={setGroupId}
          />
        )}
        <div className={lockedUserId ? undefined : 'ml-auto'}>
          <TimeRangePicker preset={preset} range={range} onChange={(p, r) => { setPreset(p); setRange(r); }} />
        </div>
      </div>
      {body}
    </div>
  );
});
