'use client';

import { useState } from 'react';
import { SaleDisputesPanel } from '@/components/disputes/SaleDisputesPanel';
import { RecentPayoutCard } from '@/components/salary/RecentPayoutCard';
import { SalarySummaryCard } from '@/components/salary/SalarySummaryCard';
import { FullScheduleDialog } from '@/components/shifts/FullScheduleDialog';
import { LeaveBalanceCard } from '@/components/shifts/LeaveBalanceCard';
import { ShiftCalendar } from '@/components/shifts/ShiftCalendar';
import { useSalaryMonth } from '@/hooks/useSalaryMonth';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';

/**
 * `/ca-portal/dashboard` — the chat agent's home: what am I earning, how much
 * time off is left, and when am I working. The balance sits above the schedule
 * because it is the constraint read *before* picking a day to request off.
 *
 * Disputes take the right-hand column from `xl`; below that they land between the
 * balance and the schedule (source order), because a queue somebody is waiting on
 * must not be scrolled past a week of shifts.
 *
 * Nothing here links to a page the viewer may not hold; only the salary cards link
 * on, to a sub-route of this page's own permission.
 *
 * **No month governs the page, and none may return:** the schedule navigates
 * itself, and the salary card shows the earliest month still owed (`month=open`,
 * decided by the server), so two scopes can never disagree.
 */
export default function CaDashboardPage() {
  const { timezone } = useViewerTimezone();
  const [fullScheduleOpen, setFullScheduleOpen] = useState(false);
  // Owned here, not in the card: the recent-payout card reads the same response.
  const salary = useSalaryMonth('open');
  const recentPayout = salary.data?.recentlyFinalized ?? null;

  return (
    <div className="grid max-w-[88rem] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <SalarySummaryCard salary={salary} />
        <LeaveBalanceCard />
      </div>

      <div className="flex min-w-0 flex-col gap-4 xl:row-span-2">
        <SaleDisputesPanel timezone={timezone} className="min-w-0" />
        {recentPayout && <RecentPayoutCard payout={recentPayout} />}
      </div>

      <div className="min-w-0">
        <ShiftCalendar view="week" timezone={timezone} showOvertime onOpenFullSchedule={() => setFullScheduleOpen(true)} />
      </div>

      <FullScheduleDialog open={fullScheduleOpen} onOpenChange={setFullScheduleOpen} timezone={timezone} />
    </div>
  );
}
