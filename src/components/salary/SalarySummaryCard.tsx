'use client';

import Link from 'next/link';
import { ArrowRight, Hourglass, Lock } from 'lucide-react';
import { Card, Chip, Skeleton } from '@heroui/react';
import { BasisTag } from '@/components/analytics/analyticsUi';
import { LoadError } from '@/components/states/LoadError';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import type { SalaryMonthState } from '@/hooks/useSalaryMonth';
import { currentMonthKey, formatMonthLabel } from '@/lib/salary/salaryDate';
import { formatHours, formatUsd } from '@/lib/salary/salaryFormat';
import { CommissionLadder } from './CommissionLadder';

/** The whole card is the link: nothing else inside it can be pressed. */
export const LINK_CARD = 'group block min-w-0 rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-focus';
export const LINK_CARD_BODY = 'gap-4 transition-colors group-hover:bg-surface-secondary';
export const LINK_CARD_ARROW = 'size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-foreground';

/**
 * The salary section on the chat-agent dashboard: what am I earning, where did
 * it come from, and what would move it. The salary figure is the only headline;
 * gross, hours and the rate are the evidence behind it.
 *
 * The dashboard owns the fetch (`useSalaryMonth('open')`) because the
 * recent-payout card reads the same response. `open` lets the server pick the
 * earliest month still owed to the agent: last month while payroll has not
 * finalised it, otherwise this one (`buildDashboardSalaryMonth`).
 */
export function SalarySummaryCard({ salary }: { salary: SalaryMonthState }) {
  const { data, loading, error, refetch } = salary;

  // Async home widgets gate the boot screen (CLAUDE.md rule 8).
  useBootPhase('ca-salary-summary', loading);

  if (loading) {
    // Shaped to the real card, so the page below does not jump when it lands.
    return (
      <Card className="gap-4" aria-busy="true" aria-label="Loading your salary">
        <Skeleton className="h-10 w-48 rounded-lg" />
        <Skeleton className="h-9 w-44 rounded-lg" />
        <Skeleton className="h-5 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-lg" />
      </Card>
    );
  }
  if (error) return <LoadError message={error} onRetry={refetch} />;
  if (!data) return null;

  const { month, totals, tier, config } = data;
  const isFinalized = data.status === 'finalized';
  const isCurrentMonth = month === currentMonthKey();

  return (
    <Link href={`/ca-portal/dashboard/salary?month=${month}`} aria-label={`View salary details for ${formatMonthLabel(month)}`} className={LINK_CARD}>
      <Card className={LINK_CARD_BODY}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-medium">Salary, {formatMonthLabel(month)}</h2>
            {/* A past month that is still open has not been paid, so it must not claim it was. */}
            <p className="text-sm text-muted">
              {isFinalized ? 'Finalised and scheduled for payout'
                : isCurrentMonth ? 'So far this month, paid on the 1st'
                : 'Month closed, awaiting payroll'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isFinalized && <Chip size="sm" variant="soft" color="success"><Lock className="size-3" aria-hidden /> Finalised</Chip>}
            {!isFinalized && !isCurrentMonth && <Chip size="sm" variant="soft" color="warning"><Hourglass className="size-3" aria-hidden /> Not finalised</Chip>}
            <ArrowRight className={LINK_CARD_ARROW} aria-hidden />
          </div>
        </div>

        <p className="text-3xl font-semibold leading-none tabular-nums">{formatUsd(totals.salary)}</p>

        <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <Part label={<>Sales <BasisTag basis="gross" /></>} value={formatUsd(totals.grossEarnings)} />
          <Part label="Commission" value={formatUsd(totals.commission)} />
          <Part label="Hourly" value={formatUsd(totals.wage)} />
          <Part label="Hours" value={formatHours(totals.hours)} />
        </dl>

        <CommissionLadder tier={tier} config={config} cumulativeGross={totals.grossEarnings} variant="compact" />
      </Card>
    </Link>
  );
}

/** One labelled figure on a line of them. */
export function Part({ label, value }: { label: React.ReactNode; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <dt className="flex items-center gap-1.5 text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
