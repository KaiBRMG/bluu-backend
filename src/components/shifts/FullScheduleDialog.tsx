'use client';

import { useState } from 'react';
import { Modal } from '@heroui/react';
import { MonthPicker } from '@/components/salary/MonthPicker';
import { addMonths, currentMonthKey } from '@/lib/salary/salaryDate';
import { ShiftCalendar } from './ShiftCalendar';

/** Further than any roster is ever planned. */
const MONTHS_AHEAD = 12;

/**
 * The whole month, on top of the dashboard: "am I on over Easter" is a question
 * the week cannot answer.
 *
 * **It is the same `ShiftCalendar`, not a second one**: requesting leave, the
 * overtime layer and the claim popover all live in the day cell, so `view="month"`
 * is the entire difference.
 *
 * The month picker's ceiling is raised on purpose: a future *salary* month has no
 * data by definition, but a roster is published ahead.
 */
export function FullScheduleDialog({ open, onOpenChange, timezone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timezone: string;
}) {
  const [month, setMonth] = useState(currentMonthKey);

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      {/* Wide because the content is seven columns: a narrower cell cannot hold a time, its accounts and an offer. */}
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-5xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pr-10">
              <div className="min-w-0">
                <Modal.Heading>Full schedule</Modal.Heading>
                <p className="text-sm text-muted">Your shifts for the month. Request time off on a shift, or claim overtime going spare.</p>
              </div>
              <MonthPicker month={month} onChange={setMonth} latest={addMonths(currentMonthKey(), MONTHS_AHEAD)} className="shrink-0" />
            </div>
          </Modal.Header>
          <Modal.Body>
            {/* `gateBoot` off: the boot screen is long gone, and its phase key is the dashboard calendar's. */}
            <ShiftCalendar view="month" month={month} timezone={timezone} showOvertime bare gateBoot={false} />
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
