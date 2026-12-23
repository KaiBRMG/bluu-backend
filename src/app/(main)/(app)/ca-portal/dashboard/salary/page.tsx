'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Alert, Card, Skeleton, Tabs } from '@heroui/react';
import { BasisTag, LEDGER_NET_NOTE } from '@/components/analytics/analyticsUi';
import { StatTile } from '@/components/charts/StatTile';
import { CommissionLadder } from '@/components/salary/CommissionLadder';
import { MonthPicker } from '@/components/filters/MonthPicker';
import { SalaryDerivation } from '@/components/salary/SalaryDerivation';
import { LoadError } from '@/components/states/LoadError';
import { useSalaryEarliestMonth } from '@/hooks/useSalaryEarliestMonth';
import { useSalaryMonth } from '@/hooks/useSalaryMonth';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { currentMonthKey, formatMonthLabel, isMonthKey } from '@/lib/salary/salaryDate';
import { formatHours, formatUsd, pluralise, signedMoneyClass } from '@/lib/salary/salaryFormat';
import type { SalaryMonthResult } from '@/lib/salary/salaryTypes';

// Overview is the tab that opens, and it needs neither of these.
const tabLoading = () => <Skeleton className="h-96 w-full rounded-3xl" />;
const SalaryDayTable = dynamic(() => import('@/components/salary/SalaryDayTable').then(m => m.SalaryDayTable), { ssr: false, loading: tabLoading });
const SalesReport = dynamic(() => import('@/components/salary/SalesReport').then(m => m.SalesReport), { ssr: false, loading: tabLoading });

/**
 * `/ca-portal/dashboard/salary` — the agent's own salary, in detail. Three tabs,
 * in the order the questions arrive: how am I doing, what did each day pay, and
 * which sales made it up.
 *
 * The month lives in the address (`?month=YYYY-MM`), so the `salaryFinalized`
 * notification can point at one; an unreadable or future value falls back to the
 * month payroll still owes.
 */
export default function SalaryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SalaryPageContent />
    </Suspense>
  );
}

function SalaryPageContent() {
  const router = useRouter();
  const requested = useSearchParams().get('month');
  const requestedMonth = requested && isMonthKey(requested) && requested <= currentMonthKey() ? requested : null;

  const [tab, setTab] = useState('overview');
  const [inspectedDay, setInspectedDay] = useState<string | null>(null);

  // No `?month=` opens the month payroll still owes, the same one the dashboard
  // card shows: on the 1st that is last month, not an empty new one.
  const { data, loading, error, refetch } = useSalaryMonth(requestedMonth ?? 'open');
  const month = requestedMonth ?? data?.month ?? currentMonthKey();
  const { timezone } = useViewerTimezone();
  const earliest = useSalaryEarliestMonth();

  const setMonth = (next: string) => {
    // The inspected day belongs to the month it was picked in.
    setInspectedDay(null);
    // `replace`: stepping through six months should not take six presses of Back to leave.
    router.replace(`/ca-portal/dashboard/salary?month=${next}`, { scroll: false });
  };

  return (
    <div className="flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/ca-portal/dashboard"
          prefetch={false}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> Dashboard
        </Link>
        <MonthPicker month={month} onChange={setMonth} earliest={earliest} />
      </div>

      {loading && <PageSkeleton />}
      {error && !loading && <LoadError message={error} onRetry={refetch} />}

      {data && !loading && (
        <>
          {data.status === 'finalized' && (
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>
                  {formatMonthLabel(month)} is finalised{data.finalizedByName ? ` by ${data.finalizedByName}` : ''}
                </Alert.Title>
                <Alert.Description>Scheduled for payout. These figures will not change.</Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          <Tabs selectedKey={tab} onSelectionChange={key => setTab(String(key))}>
            <Tabs.ListContainer className="w-fit">
              <Tabs.List aria-label="Salary views">
                <Tabs.Tab id="overview">Overview<Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="daily" className="whitespace-nowrap">Daily breakdown<Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="sales" className="whitespace-nowrap" data-salary-tab="sales">Sales report<Tabs.Indicator /></Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>

            <Tabs.Panel id="overview" className="pt-4">
              <Overview month={month} data={data} />
            </Tabs.Panel>

            <Tabs.Panel id="daily" className="flex flex-col gap-3 pt-4">
              <SalaryDayTable
                month={data}
                onInspectDay={day => {
                  setInspectedDay(day);
                  setTab('sales');
                  // The date pressed goes away with this panel; hand focus to the tab it leads to.
                  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-salary-tab="sales"]')?.focus());
                }}
              />
              <p className="max-w-prose text-sm text-muted">
                Hours come from your tracked shift time, plus a {data.config.graceMinutes}-minute grace period, capped at the
                length of the shift. Select a date to see the sales behind it.
              </p>
            </Tabs.Panel>

            <Tabs.Panel id="sales" className="pt-4">
              <SalesReport
                month={month}
                timezone={timezone}
                day={inspectedDay}
                onClearDay={() => setInspectedDay(null)}
                onSelectDay={setInspectedDay}
                onRefreshed={() => void refetch()}
              />
            </Tabs.Panel>
          </Tabs>
        </>
      )}
    </div>
  );
}

function Overview({ month, data }: { month: string; data: SalaryMonthResult }) {
  const { totals, tier, config } = data;
  const best = Math.max(0, ...data.days.map(d => d.grossEarnings));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="gap-5">
          <div>
            <h2 className="text-base font-medium">
              {data.status === 'finalized' ? `${formatMonthLabel(month)} salary` : `${formatMonthLabel(month)} so far`}
            </h2>
            <p className="mt-3 text-4xl font-semibold leading-none tabular-nums">{formatUsd(totals.salary)}</p>
            <p className="mt-3 text-sm text-muted">
              {formatUsd(totals.commission)} commission + {formatUsd(totals.wage)} hourly pay. Paid on the 1st of each month.
            </p>
          </div>
          <CommissionLadder tier={tier} config={config} cumulativeGross={totals.grossEarnings} />
        </Card>

        <div className="grid grid-cols-2 gap-4">
          <StatTile
            label={<>Earnings <BasisTag basis="gross" /></>}
            value={<span className={signedMoneyClass(totals.grossEarnings)}>{formatUsd(totals.grossEarnings)}</span>}
            hint={
              totals.saleCount > 0
                ? `${pluralise(totals.saleCount, 'sale')}${best > 0 ? ` · best day ${formatUsd(best)}` : ''}`
                : 'No sales yet. They sync from OnlyMonster three times a day.'
            }
          />
          <StatTile
            label={<>Earnings <BasisTag basis="net" note={LEDGER_NET_NOTE} /></>}
            value={formatUsd(totals.netEarnings)}
            hint={`${Math.round(100 - config.deductionRate * 100)}% of gross`}
          />
          <StatTile label="Hours worked" value={formatHours(totals.hours)} />
          <StatTile label="Days worked" value={String(totals.daysWorked)} />
        </div>
      </div>

      <Card>
        <SalaryDerivation data={data} />
      </Card>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex max-w-6xl flex-col gap-4" aria-busy="true" aria-label="Loading your salary">
      <Skeleton className="h-10 w-80 rounded-full" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
      <Skeleton className="h-16 rounded-3xl" />
    </div>
  );
}
