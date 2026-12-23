'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@heroui/react';
import { fanReportHref } from '@/components/analytics/analyticsUi';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { daysAgo } from '@/lib/analytics/analyticsFormat';
import type { FanSummary } from '@/lib/analytics/analyticsTypes';
import { SALE_KIND_COLORS } from '@/lib/analytics/chartColors';
import { formatUsd } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

const USUAL = { tips: 'tips', ppv: 'PPVs', mixed: 'tips and PPVs' } as const;
const SHOWN = 10;
const MAX = 25;

/** Fans in the order given, each opening their report. `at-risk` adds when they last bought, and what. */
export function FanList({ fans, mode }: { fans: FanSummary[]; mode: 'at-risk' | 'period' | 'lifetime' }) {
  const [all, setAll] = useState(false);
  const top = fans.slice(0, MAX);

  return (
    <div className="flex flex-col items-start gap-3">
      <ul className="w-full divide-y divide-separator">
        {top.slice(0, all ? MAX : SHOWN).map(fan => {
          const inPeriod = mode === 'period';
          const tips = inPeriod ? fan.periodTips : fan.lifetimeTips;
          const ppv = inPeriod ? fan.periodPpv : fan.lifetimePpv;
          const total = Math.max(tips + ppv, 0.01);
          return (
            <li key={`${fan.creatorId}-${fan.fanId}`}>
              <Link
                href={fanReportHref(fan.fanId)}
                prefetch={false}
                className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none hover:bg-default focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate', fan.name ? 'font-medium' : 'font-mono text-xs')}>{fan.name ?? fan.fanId}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <CreatorChip creatorId={fan.creatorId} size="xs" />
                    {mode === 'at-risk' && (
                      <span>Last bought {daysAgo(fan.lastPurchaseAt)}{fan.usual && `, usually ${USUAL[fan.usual]}`}</span>
                    )}
                  </span>
                </span>
                <span
                  className="flex h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-default"
                  role="img"
                  aria-label={`${formatUsd(ppv)} PPV, ${formatUsd(tips)} tips`}
                >
                  <span style={{ width: `${(Math.max(ppv, 0) / total) * 100}%`, background: SALE_KIND_COLORS.ppv }} />
                  <span style={{ width: `${(Math.max(tips, 0) / total) * 100}%`, background: SALE_KIND_COLORS.tip }} />
                </span>
                <span className="w-24 shrink-0 text-right tabular-nums">
                  {formatUsd(inPeriod ? fan.periodSpend : fan.lifetimeSpend)}
                  <span className="block text-xs text-muted">{inPeriod ? 'this period' : 'lifetime'}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {top.length > SHOWN && (
        <Button size="sm" variant="tertiary" onPress={() => setAll(open => !open)}>
          {all ? 'Show fewer' : `Show ${top.length - SHOWN} more`}
        </Button>
      )}
    </div>
  );
}
