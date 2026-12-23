'use client';

import { useCallback, useRef, useEffect } from 'react';
import { Description, FieldError, Input, Label, TextArea, TextField } from '@heroui/react';
import { ClockField } from '@/components/filters/ClockField';
import { DayField } from '@/components/filters/DayField';
import { MoneyField } from '@/components/filters/MoneyField';
import { TimezoneComboBox } from '@/components/settings/TimezoneComboBox';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import type { CallType, CRType } from '@/lib/campaignTracking';
import { PRIORITY_OPTIONS, hasDueDate, hasLength, toPriority, type EntryDraft, type Problem } from './entryModel';

const CALL_TYPES: CallType[] = ['Clean Video', 'Clean Voice', 'NSFW Video', 'NSFW Voice'];
const CALL_OPTIONS = CALL_TYPES.map(value => ({ value, label: value }));

/** Everything about an entry except whose it is and the fan. */
export function EntryFields({ type, draft, onChange, problems, isDisabled, creating, manager }: {
  type: CRType;
  draft: EntryDraft;
  onChange: (changes: Partial<EntryDraft>) => void;
  /** Set after a failed submit. */
  problems: ReadonlySet<Problem>;
  isDisabled?: boolean;
  creating?: boolean;
  /** Adds what only a manager sets on an existing request. */
  manager?: boolean;
}) {
  // The timezone list has ~400 rows, so its handler must keep its identity.
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  const setTimezone = useCallback((dueDateTimezone: string) => latest.current({ dueDateTimezone }), []);

  const text = (label: string, key: 'length' | 'address' | 'socialPlatform' | 'socialUsername') => (
    <TextField fullWidth variant="secondary" isDisabled={isDisabled} value={draft[key]} onChange={value => onChange({ [key]: value })}>
      <Label>{label}</Label>
      <Input />
    </TextField>
  );

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          label="Total amount" value={draft.totalAmount} isDisabled={isDisabled} isRequired isInvalid={problems.has('totalAmount')}
          error={creating ? 'Enter an amount above zero.' : 'Enter an amount.'} onChange={totalAmount => onChange({ totalAmount })}
        />
        <MoneyField
          label="Amount paid" value={draft.amountPaid} isDisabled={isDisabled} isInvalid={problems.has('amountPaid')}
          error="Enter an amount." onChange={amountPaid => onChange({ amountPaid })}
        />
      </div>
      <TextField
        fullWidth variant="secondary" validationBehavior="aria" isRequired={creating} isDisabled={isDisabled}
        isInvalid={problems.has('description')} value={draft.description} onChange={description => onChange({ description })}
      >
        <Label>Description</Label>
        <TextArea rows={4} />
        {hasDueDate(type) && <Description>The creator sees this. Say in detail what they need to do.</Description>}
        <FieldError>Describe what was agreed.</FieldError>
      </TextField>
      {hasLength(type) && text('Length', 'length')}
      {type === 'Item' && text('Address', 'address')}
      {type === 'Call' && (
        <>
          {(creating || manager) && (
            <OptionSelect
              label="Call type" placeholder="Choose a type" options={CALL_OPTIONS} value={draft.callType} isDisabled={isDisabled}
              onChange={callType => onChange({ callType })}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {text('Social platform', 'socialPlatform')}
            {text('Social username', 'socialUsername')}
          </div>
        </>
      )}
      {hasDueDate(type) && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <DayField label={type === 'Call' ? 'Call date' : 'Due date'} value={draft.dueDay} isDisabled={isDisabled} onChange={dueDay => onChange({ dueDay })} />
            {type === 'Call' && <ClockField label="Call time" value={draft.dueTime} isDisabled={isDisabled} onChange={dueTime => onChange({ dueTime })} />}
          </div>
          <TimezoneComboBox
            label="Time zone of that date" variant="secondary" value={draft.dueDateTimezone} isDisabled={isDisabled} onChange={setTimezone}
            description={creating ? 'Starts as the creator’s own. Change it only if this one is different.' : undefined}
          />
        </>
      )}
      {manager && (
        <OptionSelect
          label="Priority" options={PRIORITY_OPTIONS} value={draft.priority || 'none'} isDisabled={isDisabled}
          onChange={value => onChange({ priority: toPriority(value) })}
        />
      )}
    </>
  );
}
