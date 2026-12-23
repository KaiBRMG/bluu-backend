'use client';

import type { CreateShiftPayload, ShiftUser, UpdateShiftPayload, useShifts } from '@/hooks/useShifts';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import ShiftModal from './ShiftModal';

/** The shift to change, or where a new one goes. An absent `userId` leaves the employee to be chosen. */
export type ShiftDraft = { shift: ExpandedShift } | { userId?: string; date: string };

/** The shift form wired to a week's writes, for the schedule grid and the person drawer. */
export function ShiftEditor({ draft, users, timezone, week, onClose }: {
  draft: ShiftDraft;
  users: ShiftUser[];
  timezone: string;
  week: Pick<ReturnType<typeof useShifts>, 'createShift' | 'updateShift' | 'deleteShift'>;
  onClose: () => void;
}) {
  const target = 'shift' in draft
    ? { shift: draft.shift, onDelete: week.deleteShift }
    : { prefillUserId: draft.userId ?? '', prefillDate: draft.date };
  return (
    <ShiftModal
      {...target}
      users={users}
      viewerTimezone={timezone}
      onSave={(shiftId, payload) => shiftId
        ? week.updateShift(shiftId, payload as UpdateShiftPayload)
        : week.createShift(payload as CreateShiftPayload)}
      onClose={onClose}
    />
  );
}
