'use client';

import { useState } from 'react';
import { TZDate } from '@date-fns/tz';
import { parseDate, parseDateTime } from '@internationalized/date';
import {
  Alert, Button, Calendar, Checkbox, DateField, DatePicker, Label, Modal, NumberField, Radio, RadioGroup,
  ToggleButton, ToggleButtonGroup,
} from '@heroui/react';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { CalendarBody } from '@/components/states/CalendarBody';
import type { ShiftUser, CreateShiftPayload, UpdateShiftPayload } from '@/hooks/useShifts';
import { useSalaryConfig } from '@/hooks/useSalaryConfig';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import { toLocalDateStr as toLocalDateString, safeTimezone } from '@/lib/utils/timezone';
import { CreatorAssignmentField } from './CreatorAssignmentField';

// ─── Types ───────────────────────────────────────────────────────────

type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';
type DeleteMode = 'single' | 'future' | 'series';
type SaveMode   = 'single' | 'future' | 'all';

interface Props {
  mode: 'create' | 'edit';
  shift?: ExpandedShift;        // for edit
  prefillUserId?: string;       // for create from cell click
  prefillDate?: string;         // "YYYY-MM-DD" for create from cell click
  /**
   * Create from a creator's cell (Shift Calendar): the account starts assigned
   * and **no employee is preselected** — the admin is filling a gap and the
   * question is who. Without this the employee defaults to the first in the list.
   */
  prefillCreatorId?: string;
  users: ShiftUser[];
  viewerTimezone: string;       // admin's IANA timezone — all display/input is in this tz
  onSave: (shiftId: string | null, payload: CreateShiftPayload | UpdateShiftPayload, saveMode: SaveMode) => Promise<void>;
  onDelete?: (shiftId: string, mode: DeleteMode, overrideDate?: string) => Promise<void>;
  onClose: () => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

function toLocalTimeString(ms: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: safeTimezone(tz), hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
}

/** Convert a local "YYYY-MM-DD HH:mm" in a given IANA tz to a UTC ISO string. */
function localToUtcIso(dateStr: string, timeStr: string, tz: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, min]  = timeStr.split(':').map(Number);
  return new TZDate(y, m - 1, d, h, min, tz).toISOString();
}

/** A labelled date, with a time when `time` is given. An emptied field reports ''. */
function WhenField({ label, date, time, onChange }: {
  label: string;
  date: string;
  time?: string;
  onChange: (date: string, time: string) => void;
}) {
  const parse = () => (time === undefined ? parseDate(date) : parseDateTime(`${date}T${time}`));
  return (
    <DatePicker
      granularity={time === undefined ? 'day' : 'minute'}
      hourCycle={24}
      firstDayOfWeek="mon"
      value={date && time !== '' ? parse() : null}
      onChange={next => {
        if (!next) onChange('', '');
        else onChange(next.toString().slice(0, 10), next.toString().slice(11, 16));
      }}
    >
      <Label>{label}</Label>
      <DateField.Group fullWidth variant="secondary">
        <DateField.Input>{segment => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger>
            <DatePicker.TriggerIndicator />
          </DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <DatePicker.Popover>
        <Calendar aria-label={label}>
          <CalendarBody />
        </Calendar>
      </DatePicker.Popover>
    </DatePicker>
  );
}

function CountField({ label, hideLabel = false, value, max, isDisabled, onChange }: {
  label: string;
  hideLabel?: boolean;
  value: number;
  max: number;
  isDisabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <NumberField
      aria-label={hideLabel ? label : undefined}
      variant="secondary"
      minValue={1}
      maxValue={max}
      value={value}
      isDisabled={isDisabled}
      onChange={next => onChange(Math.max(1, next || 1))}
    >
      {!hideLabel && <Label>{label}</Label>}
      <NumberField.Group>
        <NumberField.DecrementButton />
        <NumberField.Input className="w-14" />
        <NumberField.IncrementButton />
      </NumberField.Group>
    </NumberField>
  );
}

// ─── Component ───────────────────────────────────────────────────────

export default function ShiftModal({
  mode,
  shift,
  prefillUserId,
  prefillDate,
  prefillCreatorId,
  users,
  viewerTimezone,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const isEdit   = mode === 'edit';
  const isRecurringShift = !!shift?.isRecurring;

  // Only used for the "pays $X/hour" hint under the creator picker. Absent
  // while it loads, which the field renders around rather than blocking on.
  const salaryConfig = useSalaryConfig();

  // Employee's IANA timezone — used only for storing wallClock/userTimezone in Firestore
  const getUserTz = (uid: string) => users.find(u => u.uid === uid)?.timezone || 'UTC';

  // ── Form state ──────────────────────────────────────────────────────
  // All dates/times are in the admin's timezone (viewerTimezone)
  const defaultUser = prefillUserId ?? shift?.userId ?? (prefillCreatorId ? '' : users[0]?.uid ?? '');

  const defaultStartDate = prefillDate
    ?? (shift ? toLocalDateString(shift.occurrenceStart, viewerTimezone) : new Date().toISOString().slice(0, 10));
  const defaultEndDate   = shift
    ? toLocalDateString(shift.occurrenceEnd, viewerTimezone)
    : defaultStartDate;
  const defaultStartTime = shift ? toLocalTimeString(shift.occurrenceStart, viewerTimezone) : '09:00';
  const defaultEndTime   = shift ? toLocalTimeString(shift.occurrenceEnd,   viewerTimezone) : '17:00';

  const [userId,        setUserId]        = useState(defaultUser);
  const [startDate,     setStartDate]     = useState(defaultStartDate);
  const [endDate,       setEndDate]       = useState(defaultEndDate);
  const [startTime,     setStartTime]     = useState(defaultStartTime);
  const [endTime,       setEndTime]       = useState(defaultEndTime);
  const [isRecurring,   setIsRecurring]   = useState(shift?.isRecurring ?? false);
  const [frequency,     setFrequency]     = useState<RecurrenceFrequency>(
    (shift?.recurrence?.frequency as RecurrenceFrequency) ?? 'weekly',
  );
  const [interval,      setInterval]      = useState(shift?.recurrence?.interval ?? 1);
  // Weekly on no day is not a schedule, so it starts on the shift's own day.
  const [daysOfWeek,    setDaysOfWeek]    = useState<number[]>(
    shift?.recurrence?.daysOfWeek?.length ? shift.recurrence.daysOfWeek : [weekdayOf(defaultStartDate)],
  );
  const [endCondition,  setEndCondition]  = useState<'none' | 'date' | 'count'>(
    shift?.recurrence?.endDate ? 'date' :
    shift?.recurrence?.count  ? 'count' : 'none',
  );
  const [recurEndDate,  setRecurEndDate]  = useState(
    shift?.recurrence?.endDate ? new Date(shift.recurrence.endDate as unknown as string).toISOString().slice(0, 10) : '',
  );
  const [count,         setCount]         = useState(shift?.recurrence?.count ?? 10);
  // Creator assignment. Absent on every shift created before this existed,
  // which is exactly the case the salary engine's inferred-account fallback
  // covers — see salaryEngine.ts.
  const [creatorIds,    setCreatorIds]    = useState<string[]>(shift?.creatorIds ?? (prefillCreatorId ? [prefillCreatorId] : []));
  // Which of those accounts are overtime the agent works *without* extra pay.
  // Absent on every shift written before this control existed, which reads as
  // "all regular" — the behaviour those shifts were priced at.
  const [overtimeCreatorIds, setOvertimeCreatorIds] = useState<string[]>(shift?.overtimeCreatorIds ?? []);

  /** Choosing which occurrences is a step of this dialog: a dialog never opens another. */
  const [step,     setStep]     = useState<'form' | 'save-scope' | 'delete'>('form');
  const [saving,   setSaving]   = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error,    setError]    = useState<string | null>(null);
  const busy = saving || deleting;

  // ── Validation ────────────────────────────────────────────────────────
  function validate(): string | null {
    if (!userId)     return 'Please select an employee.';
    if (!startDate)  return 'Please set a start date.';
    if (!endDate)    return 'Please set an end date.';
    if (!startTime)  return 'Please set a start time.';
    if (!endTime)    return 'Please set an end time.';
    // Validate using the admin's timezone (what they entered)
    const startMs = new Date(localToUtcIso(startDate, startTime, viewerTimezone)).getTime();
    const endMs   = new Date(localToUtcIso(endDate,   endTime,   viewerTimezone)).getTime();
    if (endMs <= startMs) return 'End must be after start.';
    if (isRecurring && frequency === 'weekly' && daysOfWeek.length === 0)
      return 'Select at least one day for weekly recurrence.';
    return null;
  }

  // ── Build payload ────────────────────────────────────────────────────
  function buildPayload() {
    // Admin enters times in viewerTimezone → convert to UTC ISO strings
    const startUtcIso = localToUtcIso(startDate, startTime, viewerTimezone);
    const endUtcIso   = localToUtcIso(endDate,   endTime,   viewerTimezone);

    // For Firestore: wallClock times and userTimezone must be in the employee's tz
    // so DST-safe recurrence expansion fires at the right wall-clock time for them.
    const employeeTz       = getUserTz(userId);
    const startMs          = new Date(startUtcIso).getTime();
    const endMs            = new Date(endUtcIso).getTime();
    const wallClockStart   = toLocalTimeString(startMs, employeeTz);
    const wallClockEnd     = toLocalTimeString(endMs,   employeeTz);

    const recurrencePayload = isRecurring ? {
      frequency,
      interval,
      daysOfWeek: frequency === 'weekly' ? daysOfWeek : [],
      endDate: endCondition === 'date' && recurEndDate ? recurEndDate + 'T00:00:00.000Z' : null,
      count:   endCondition === 'count' ? count : null,
      parentShiftId: null,
    } : null;

    return {
      userId,
      startTime:      startUtcIso,
      endTime:        endUtcIso,
      wallClockStart,
      wallClockEnd,
      userTimezone:   employeeTz,
      recurrence:     recurrencePayload,
      creatorIds,
      // Sent alongside the assignment, never on its own — the server intersects
      // the two, so an id dropped from `creatorIds` cannot survive here.
      overtimeCreatorIds,
    };
  }

  // ── Save handlers ────────────────────────────────────────────────────
  async function handleSave(saveMode: SaveMode) {
    const validationError = validate();
    if (validationError) { setError(validationError); return; }

    setSaving(true);
    setError(null);

    try {
      const payload = buildPayload();

      if (isEdit && shift) {
        const updatePayload: UpdateShiftPayload = {
          ...payload,
          ...(saveMode !== 'all' && {
            saveMode: saveMode as 'single' | 'future',
            overrideDate: shift.overrideDate ?? shift.startTime,
          }),
        };
        await onSave(shift.shiftId, updatePayload, saveMode);
      } else {
        await onSave(null, payload as CreateShiftPayload, saveMode);
      }

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shift');
      setStep('form');
    } finally {
      setSaving(false);
    }
  }

  function handleSaveClick() {
    const validationError = validate();
    if (validationError) { setError(validationError); return; }

    setError(null);
    if (isEdit && isRecurringShift) {
      setStep('save-scope');
    } else {
      void handleSave('all');
    }
  }

  // ── Delete handlers ──────────────────────────────────────────────────
  async function handleDelete(deleteMode: DeleteMode) {
    if (!shift || !onDelete) return;

    setDeleting(true);
    setError(null);

    try {
      await onDelete(
        shift.shiftId,
        deleteMode,
        (deleteMode === 'single' || deleteMode === 'future')
          ? (shift.overrideDate ?? shift.startTime)
          : undefined,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete shift');
      setDeleting(false);
    }
  }

  const errorAlert = error && (
    <Alert status="danger" role="alert">
      <Alert.Indicator />
      <Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content>
    </Alert>
  );

  const form = (
    <>
      <Modal.CloseTrigger />
      <Modal.Header><Modal.Heading>{isEdit ? 'Edit shift' : 'New shift'}</Modal.Heading></Modal.Header>
      <Modal.Body className="text-foreground flex flex-col gap-5">
        <OptionSelect
          label="Employee"
          value={userId}
          options={users.map(u => ({ value: u.uid, label: u.displayName }))}
          onChange={uid => { setUserId(uid); setError(null); }}
          placeholder="Choose an employee"
          isDisabled={isEdit}
        />

        <div className="flex flex-col gap-1.5">
          <div className="grid gap-4 sm:grid-cols-2">
            <WhenField
              label="Starts"
              date={startDate}
              time={startTime}
              onChange={(date, time) => {
                // A same-day shift moves as a whole; one that crosses midnight keeps its end.
                if (date && endDate === startDate) setEndDate(date);
                setStartDate(date);
                setStartTime(time);
              }}
            />
            <WhenField
              label="Ends"
              date={endDate}
              time={endTime}
              onChange={(date, time) => { setEndDate(date); setEndTime(time); }}
            />
          </div>
          <p className="text-xs text-muted">Times are in {viewerTimezone}</p>
        </div>

        {/* After the times because the wage depends on both: the rate comes from
            the account count, the pay from the hours. Seeing them together is what
            makes the cost of a fourth account legible at the moment of assigning it. */}
        <CreatorAssignmentField
          value={creatorIds}
          onChange={setCreatorIds}
          overtimeValue={overtimeCreatorIds}
          onOvertimeChange={setOvertimeCreatorIds}
          wageTiers={salaryConfig?.wageTiers}
          paysWage={shift?.paysWage ?? true}
        />

        {!isEdit && (
          <Checkbox isSelected={isRecurring} onChange={setIsRecurring}>
            <Checkbox.Content>
              <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
              Recurring shift
            </Checkbox.Content>
          </Checkbox>
        )}

        {isRecurring && (
          <fieldset className="flex flex-col gap-4 rounded-xl bg-surface-secondary p-4">
            <legend className="sr-only">When it repeats</legend>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4">
              <OptionSelect
                label="Repeats"
                value={frequency}
                options={FREQUENCIES}
                onChange={next => {
                  setFrequency(next as RecurrenceFrequency);
                  if (next === 'weekly' && daysOfWeek.length === 0 && startDate) setDaysOfWeek([weekdayOf(startDate)]);
                }}
              />
              <CountField
                label={{ daily: 'Every … days', weekly: 'Every … weeks', monthly: 'Every … months' }[frequency]}
                value={interval}
                max={99}
                onChange={setInterval}
              />
            </div>

            {frequency === 'weekly' && (
              <div className="flex flex-col gap-1.5">
                <span id="shift-repeat-days" className="text-sm font-medium">Repeat on</span>
                <ToggleButtonGroup
                  aria-labelledby="shift-repeat-days"
                  isDetached
                  size="sm"
                  selectionMode="multiple"
                  selectedKeys={daysOfWeek.map(String)}
                  onSelectionChange={keys => setDaysOfWeek([...keys].map(Number))}
                  className="flex-wrap"
                >
                  {DAY_LABELS.map((label, dow) => <ToggleButton key={label} id={String(dow)}>{label}</ToggleButton>)}
                </ToggleButtonGroup>
              </div>
            )}

            <div className="flex flex-col gap-3">
              <RadioGroup
                value={endCondition}
                onChange={next => setEndCondition(next as typeof endCondition)}
              >
                <Label>Ends</Label>
                {([['none', 'Never'], ['date', 'On a date'], ['count', 'After a number of shifts']] as const).map(([value, label]) => (
                  <Radio key={value} value={value}>
                    <Radio.Content>
                      <Radio.Control><Radio.Indicator /></Radio.Control>
                      {label}
                    </Radio.Content>
                  </Radio>
                ))}
              </RadioGroup>
              {endCondition === 'date' && <WhenField label="Last day" date={recurEndDate} onChange={setRecurEndDate} />}
              {endCondition === 'count' && <CountField label="Number of shifts" value={count} max={999} onChange={setCount} />}
            </div>
          </fieldset>
        )}
      </Modal.Body>
      {/* Outside the scrolling body, so a refused save is never below the fold. */}
      {errorAlert && <div className="py-5">{errorAlert}</div>}
      <Modal.Footer>
        {isEdit && onDelete && (
          <Button variant="danger-soft" className="mr-auto" isDisabled={busy} onPress={() => { setError(null); setStep('delete'); }}>
            Delete…
          </Button>
        )}
        <Button variant="tertiary" isDisabled={busy} onPress={onClose}>Cancel</Button>
        <Button isPending={saving} onPress={handleSaveClick}>{saving ? 'Saving…' : 'Save'}</Button>
      </Modal.Footer>
    </>
  );

  const saveScope = (
    <>
      <Modal.Header><Modal.Heading>Edit recurring shift</Modal.Heading></Modal.Header>
      <Modal.Body className="text-foreground"><p className="text-sm">Which occurrences do you want to update?</p></Modal.Body>
      <Modal.Footer className="flex-col items-stretch">
        <Button isDisabled={busy} onPress={() => void handleSave('single')}>This occurrence only</Button>
        <Button isDisabled={busy} variant="secondary" onPress={() => void handleSave('future')}>This and all future occurrences</Button>
        <Button isDisabled={busy} variant="tertiary" onPress={() => setStep('form')}>Back</Button>
      </Modal.Footer>
    </>
  );

  const deleteStep = (
    <>
      <Modal.Header><Modal.Heading>Delete shift?</Modal.Heading></Modal.Header>
      <Modal.Body className="text-foreground flex flex-col gap-4">
        <p className="text-sm">
          {isRecurringShift ? 'Which occurrences do you want to delete? This cannot be undone.' : 'This cannot be undone.'}
        </p>
        {errorAlert}
      </Modal.Body>
      <Modal.Footer className={isRecurringShift ? 'flex-col items-stretch' : undefined}>
        {isRecurringShift ? (
          <>
            <Button isDisabled={busy} variant="danger-soft" onPress={() => void handleDelete('single')}>This occurrence only</Button>
            <Button isDisabled={busy} variant="danger-soft" onPress={() => void handleDelete('future')}>This and all future occurrences</Button>
            <Button isDisabled={busy} variant="danger" onPress={() => void handleDelete('series')}>All occurrences</Button>
            <Button isDisabled={busy} variant="tertiary" onPress={() => { setError(null); setStep('form'); }}>Back</Button>
          </>
        ) : (
          <>
            <Button isDisabled={busy} variant="tertiary" onPress={() => { setError(null); setStep('form'); }}>Back</Button>
            <Button isPending={deleting} variant="danger" onPress={() => void handleDelete('single')}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        )}
      </Modal.Footer>
    </>
  );

  return (
    <Modal.Backdrop
      isOpen
      onOpenChange={open => { if (!open && !busy) onClose(); }}
      isKeyboardDismissDisabled={busy}
    >
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog className="sm:max-w-xl">
          {step === 'form' ? form : step === 'save-scope' ? saveScope : deleteStep}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
