'use client';

import { useState, type FormEvent } from 'react';
import { Button, Description, Label, Modal, Radio, RadioGroup, TextArea, TextField, toast } from '@heroui/react';
import { useLeaveRequests } from '@/hooks/useLeaveRequests';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { computeLeaveBalance, formatLeavePeriod, leavePeriodOf } from '@/lib/leave/leaveBalance';
import { pluralise } from '@/lib/salary/salaryFormat';
import { safeTimezone } from '@/lib/utils/timezone';

/** Notice an agent must give. Mirrors `MIN_LEAVE_NOTICE_DAYS` in the leave route, which is the authority. */
export const MIN_LEAVE_NOTICE_DAYS = 4;

export interface LeaveTarget {
  shiftId: string;
  occurrenceStart: number;
}

type LeaveType = 'paid' | 'unpaid';
type SubmitLeave = (leaveType: LeaveType, reason: string) => Promise<void>;

/**
 * Requesting time off against one shift occurrence. Always a **specific
 * occurrence**, never a free date range: approving it releases *those* creator
 * accounts on *that* day to the overtime board.
 *
 * The caller owns the submit; it knows which hooks to refetch afterwards.
 */
export function RequestLeaveDialog({ target, onClose, onSubmit }: {
  /** Null closes the dialog. */
  target: LeaveTarget | null;
  onClose: () => void;
  onSubmit: SubmitLeave;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <Modal.Backdrop isOpen={target !== null} onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          {/* Mounted per opening, so a cancelled draft never comes back. */}
          {target && <LeaveForm target={target} saving={saving} setSaving={setSaving} onClose={onClose} onSubmit={onSubmit} />}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function LeaveForm({ target, saving, setSaving, onClose, onSubmit }: {
  target: LeaveTarget;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onClose: () => void;
  onSubmit: SubmitLeave;
}) {
  const { userData } = useUserData();
  const { leaveRequests } = useLeaveRequests();
  const { timezone } = useViewerTimezone();

  const [leaveType, setLeaveType] = useState<LeaveType>('unpaid');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Unpaid leave is charged to the month it is asked in, not the shift's month.
  const [askedAt] = useState(() => Date.now());

  // Through the same function the server checks against. The calendar opens this
  // only once the request list has loaded, so `leaveRequests` is the real list.
  const balance = (type: LeaveType) => {
    const key = leavePeriodOf(type, { occurrenceStart: target.occurrenceStart, requestedAt: askedAt });
    return { left: Math.max(0, computeLeaveBalance(userData, leaveRequests, type, key).remaining), period: formatLeavePeriod(key) };
  };
  const balances = { unpaid: balance('unpaid'), paid: balance('paid') };
  const chosen = balances[leaveType];

  // Paid leave is approved on its merits, so it needs a stated reason; the server enforces the same.
  const reasonRequired = leaveType === 'paid';
  const canSubmit = chosen.left > 0 && (!reasonRequired || reason.trim().length >= 3);

  const describe = (type: LeaveType) => {
    if (type === 'paid' && userData?.hasPaidLeave !== true) return 'Not enabled on your account';
    const { left, period } = balances[type];
    return left > 0 ? `${pluralise(left, 'day')} left in ${period}` : `None left in ${period}`;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit(leaveType, reason.trim());
      toast.success('Leave requested', { description: 'An admin will review it.' });
      onClose();
    } catch (err) {
      // The server's message names the rule that was hit: the notice period, a spent balance, a duplicate.
      setError(err instanceof Error ? err.message : 'Could not request leave');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Modal.Header>
        <Modal.Heading>Request time off</Modal.Heading>
        <p className="text-sm tabular-nums text-muted">
          {new Intl.DateTimeFormat('en-US', {
            timeZone: safeTimezone(timezone), weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
          }).format(target.occurrenceStart)}
        </p>
      </Modal.Header>
      <Modal.Body className="flex flex-col gap-4">
        <RadioGroup variant="secondary" value={leaveType} onChange={value => setLeaveType(value as LeaveType)} isDisabled={saving}>
          <Label>Type</Label>
          {(['unpaid', 'paid'] as const).map(type => (
            <Radio key={type} value={type} isDisabled={balances[type].left === 0}>
              <Radio.Content>
                <Radio.Control><Radio.Indicator /></Radio.Control>
                {type === 'paid' ? 'Paid' : 'Unpaid'}
              </Radio.Content>
              <Description>{describe(type)}</Description>
            </Radio>
          ))}
        </RadioGroup>

        <TextField fullWidth value={reason} onChange={setReason} maxLength={500} isDisabled={saving}>
          <Label>Reason ({reasonRequired ? 'required' : 'optional'})</Label>
          <TextArea rows={3} variant="secondary" placeholder={reasonRequired ? 'A short note so this can be reviewed' : 'Anything an admin should know'} />
        </TextField>

        <div className="flex flex-col gap-2 text-sm text-muted">
          {/* Guidance, not a gate: the request still goes through and an admin decides. */}
          <p>Leave not requested at least {MIN_LEAVE_NOTICE_DAYS} days in advance may be rejected.</p>
          {canSubmit && (
            <p>
              After this you will have{' '}
              <span className="tabular-nums text-foreground">{pluralise(chosen.left - 1, 'day')} of {leaveType} leave</span> left in{' '}
              {chosen.period}. The day comes back if this is rejected. Approving it frees your accounts that day for someone else to cover.
            </p>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-danger-soft-foreground">{error}</p>}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="tertiary" onPress={onClose} isDisabled={saving}>Cancel</Button>
        <Button type="submit" isPending={saving} isDisabled={!canSubmit}>Request</Button>
      </Modal.Footer>
    </form>
  );
}
