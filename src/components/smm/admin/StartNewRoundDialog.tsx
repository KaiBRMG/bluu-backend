'use client';

import { useState } from 'react';
import { type CalendarDate, getLocalTimeZone } from '@internationalized/date';
import { Button, Calendar, DateField, DatePicker, Label, Modal, toast } from '@heroui/react';
import { CalendarBody } from '@/components/states/CalendarBody';

function RoundDate({ label, value, onChange }: {
  label: string;
  value: CalendarDate | null;
  onChange: (date: CalendarDate | null) => void;
}) {
  return (
    <DatePicker value={value} onChange={onChange}>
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

/**
 * Start-new-round dialog. Warns that a new round ends the current one (the
 * latest round is always "current"), then collects the round window.
 */
export function StartNewRoundDialog({
  open,
  onOpenChange,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStart: (start: string, end: string) => Promise<void>;
}) {
  const [start, setStart] = useState<CalendarDate | null>(null);
  const [end, setEnd] = useState<CalendarDate | null>(null);
  const [saving, setSaving] = useState(false);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) { setStart(null); setEnd(null); }
  }

  const handleStart = async () => {
    if (!start || !end) return;
    if (start.compare(end) >= 0) {
      toast.danger('Round start must be before end');
      return;
    }
    setSaving(true);
    try {
      const zone = getLocalTimeZone();
      await onStart(start.toDate(zone).toISOString(), end.toDate(zone).toISOString());
      toast.success('New round started');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to start round');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!saving}>
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Start a new round</Modal.Heading>
            <p className="text-sm text-muted">
              Starting a new round ends the current one — the newest round becomes active and new
              submissions accumulate against it.
            </p>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-3 text-foreground">
            <RoundDate label="Round start" value={start} onChange={setStart} />
            <RoundDate label="Round end" value={end} onChange={setEnd} />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={() => onOpenChange(false)} isDisabled={saving}>Cancel</Button>
            <Button onPress={handleStart} isPending={saving} isDisabled={!start || !end}>Start round</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
