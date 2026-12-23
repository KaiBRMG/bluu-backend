'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
import { Button, Description, Input, InputGroup, Label, Popover, TextField, toast } from '@heroui/react';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatSalaryField } from '@/lib/salary/salaryFormat';
import type { SalaryDayResult, SalaryMonthResult, SalaryOverrideField } from '@/lib/salary/salaryTypes';

/**
 * Editing one figure on one day.
 *
 * A popover rather than an inline input, because this is money: an inline cell
 * commits on blur, so a mis-key and a click elsewhere would silently change what
 * somebody gets paid. The popover shows what the system calculated, requires a
 * reason (the agent sees it beside the figure), offers the revert, and needs a
 * deliberate Save.
 *
 * The response is the **recomputed month**, applied wholesale: raising a day's
 * gross can move the commission tier on every later day of the month, which no
 * client-side patch can reproduce.
 */

const FIELD_LABELS: Record<SalaryOverrideField, { title: string; help: string; step: string; prefix?: string; suffix?: string }> = {
  grossEarnings: { title: 'Gross sales', help: 'Total sales for the day. Changing this re-runs the commission tier for every later day in the month.', step: '0.01', prefix: '$' },
  hours: { title: 'Hours', help: 'Payable hours, in decimals. 7.75 is seven hours forty-five.', step: '0.25' },
  accountCount: { title: 'Accounts', help: 'Creator accounts worked. This sets the hourly rate.', step: '1' },
  hourlyRate: { title: 'Hourly rate', help: 'Overrides the rate the account count would set.', step: '0.5', prefix: '$' },
  commissionPercent: { title: 'Commission rate', help: 'Overrides the tier for this day only.', step: '0.5', suffix: '%' },
  commission: { title: 'Commission', help: 'Overrides the calculated commission for this day.', step: '0.01', prefix: '$' },
  wage: { title: 'Hourly pay', help: 'Overrides hours × rate for this day.', step: '0.01', prefix: '$' },
  salary: { title: 'Salary', help: 'Overrides the day total outright. Commission and hourly pay are left as they are.', step: '0.01', prefix: '$' },
};

interface EditorProps {
  userId: string;
  day: string;
  field: SalaryOverrideField;
  currentValue: number;
  computedValue: number;
  override?: SalaryDayResult['overrides'][SalaryOverrideField];
  onApplied: (month: SalaryMonthResult) => void;
}

export function SalaryCellEditor({ open, onOpenChange, children, ...editor }: EditorProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const { title } = FIELD_LABELS[editor.field];
  const dayLabel = formatDayLabelWithWeekday(editor.day);
  return (
    <Popover isOpen={open} onOpenChange={onOpenChange}>
      <Button
        size="sm"
        variant="ghost"
        className="h-8 w-full min-w-0 justify-end gap-1 px-2 text-sm font-normal"
        aria-label={`Edit ${title.toLowerCase()} for ${dayLabel}`}
      >
        {children}
        {editor.override && <Pencil className="size-3 shrink-0 text-accent" aria-hidden />}
      </Button>
      <Popover.Content placement="bottom end" className="w-80">
        <Popover.Dialog>
          <Popover.Heading>{title}, {dayLabel}</Popover.Heading>
          {/* Mounted per opening, so a cancelled draft never comes back. */}
          <EditorForm {...editor} />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

function EditorForm({ userId, day, field, currentValue, computedValue, override, onApplied }: EditorProps) {
  const authFetch = useAuthFetch();
  const meta = FIELD_LABELS[field];
  const [value, setValue] = useState(String(currentValue));
  const [reason, setReason] = useState(override?.reason ?? '');
  const [saving, setSaving] = useState<'save' | 'revert' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (kind: 'save' | 'revert') => {
    const amount = Number(value);
    if (kind === 'save') {
      if (!value.trim() || !Number.isFinite(amount)) return setError('Enter a number.');
      if (reason.trim().length < 3) return setError('Add a short reason. The agent sees it beside the edited figure.');
    }
    setSaving(kind);
    setError(null);
    try {
      const month = (await (kind === 'save'
        ? authFetch('/api/ca-salary/override', { method: 'PUT', body: JSON.stringify({ userId, day, field, value: amount, reason: reason.trim() }) })
        : authFetch(`/api/ca-salary/override?userId=${encodeURIComponent(userId)}&day=${day}&field=${field}`, { method: 'DELETE' })
      )) as SalaryMonthResult;
      toast.success(kind === 'save' ? `${meta.title} set for ${formatDayLabelWithWeekday(day)}` : `${meta.title} reverted to the calculated value`);
      onApplied(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
      setSaving(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send('save');
  };

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-4">
      <TextField fullWidth type="number" value={value} onChange={setValue} isDisabled={!!saving} autoFocus>
        <Label>Value</Label>
        <InputGroup fullWidth variant="secondary">
          {meta.prefix && <InputGroup.Prefix className="text-muted">{meta.prefix}</InputGroup.Prefix>}
          <InputGroup.Input step={meta.step} className="tabular-nums" onFocus={e => e.currentTarget.select()} />
          {meta.suffix && <InputGroup.Suffix className="text-muted">{meta.suffix}</InputGroup.Suffix>}
        </InputGroup>
        <Description>{meta.help}</Description>
      </TextField>
      <TextField fullWidth value={reason} onChange={setReason} maxLength={280} isDisabled={!!saving}>
        <Label>Reason</Label>
        <Input variant="secondary" placeholder="Agreed with agent on 3 Sep" />
        <Description>Shown to the agent.</Description>
      </TextField>
      <p className="text-xs text-muted">
        Calculated value: <span className="tabular-nums text-foreground">{formatSalaryField(field, computedValue)}</span>
        {override && `, currently set by ${override.setByName ?? 'an administrator'}`}
      </p>
      {error && <p role="alert" className="text-xs text-danger-soft-foreground">{error}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" className="flex-1" isPending={saving === 'save'} isDisabled={saving === 'revert'}>Save</Button>
        {override && (
          <Button size="sm" variant="tertiary" isPending={saving === 'revert'} isDisabled={saving === 'save'} onPress={() => void send('revert')}>
            <RotateCcw className="size-3.5" aria-hidden /> Revert
          </Button>
        )}
      </div>
    </form>
  );
}
