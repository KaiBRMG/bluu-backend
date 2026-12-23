'use client';

import Link from 'next/link';
import { ArrowRight, Lock } from 'lucide-react';
import { Card, Chip } from '@heroui/react';
import { formatMonthLabel } from '@/lib/salary/salaryDate';
import { formatRelative, formatUsd } from '@/lib/salary/salaryFormat';
import type { RecentlyFinalizedSalary } from '@/lib/salary/salaryTypes';
import { LINK_CARD, LINK_CARD_ARROW, LINK_CARD_BODY, Part } from './SalarySummaryCard';

/**
 * "Last month is paid": once payroll finalises last month the salary card moves
 * on, and the figure the agent waited on would vanish the moment it became real.
 * This keeps it in view for a few days (`RECENTLY_FINALIZED_WINDOW_MS`, decided
 * by the server), then gets out of the way.
 */
export function RecentPayoutCard({ payout }: { payout: RecentlyFinalizedSalary }) {
  const label = formatMonthLabel(payout.month);
  return (
    <Link href={`/ca-portal/dashboard/salary?month=${payout.month}`} aria-label={`View finalised salary for ${label}`} className={LINK_CARD}>
      <Card className={LINK_CARD_BODY}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-medium">Salary, {label}</h2>
            <p className="text-sm text-muted">Finalised {formatRelative(payout.finalizedAt)}, scheduled for payout</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Chip size="sm" variant="soft" color="success"><Lock className="size-3" aria-hidden /> Finalised</Chip>
            <ArrowRight className={LINK_CARD_ARROW} aria-hidden />
          </div>
        </div>
        <p className="text-2xl font-semibold leading-none tabular-nums">{formatUsd(payout.salary)}</p>
        <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <Part label="Commission" value={formatUsd(payout.commission)} />
          <Part label="Hourly" value={formatUsd(payout.wage)} />
        </dl>
      </Card>
    </Link>
  );
}
