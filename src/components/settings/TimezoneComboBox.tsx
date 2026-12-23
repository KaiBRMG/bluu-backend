'use client';

import { memo, useMemo } from 'react';
import { ComboBox, Description, Input, Label, ListBox } from '@heroui/react';
import { getTimezoneList, type TimezoneOption } from '@/lib/timezoneData';

let everyZone: TimezoneOption[] | null = null;
/** Built once: ~400 zones, each with its own formatter. */
const allZones = () => (everyZone ??= getTimezoneList());

/**
 * A searchable timezone picker. The list is ~400 zones, filtered as you type.
 * Memoised: React Aria builds the whole list even while it is closed, so it
 * should not rebuild every time something elsewhere in the form changes. Pass
 * a stable `onChange` for that to hold.
 */
export const TimezoneComboBox = memo(function TimezoneComboBox({ label, hideLabel, description, items, value, onChange, autoFocus, isDisabled, variant }: {
  label: string;
  hideLabel?: boolean;
  description?: string;
  /** Defaults to every zone. */
  items?: TimezoneOption[];
  value: string;
  onChange: (tz: string) => void;
  autoFocus?: boolean;
  isDisabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  // A stored zone the browser does not list (plain "UTC") must still show.
  const options = useMemo(() => {
    const list = items ?? allZones();
    return !value || list.some(tz => tz.value === value) ? list : [{ value, label: value, offset: '' }, ...list];
  }, [items, value]);

  return (
    <ComboBox
      fullWidth
      variant={variant}
      selectedKey={value || null}
      onSelectionChange={key => { if (typeof key === 'string') onChange(key); }}
      autoFocus={autoFocus}
      isDisabled={isDisabled}
    >
      <Label className={hideLabel ? 'sr-only' : undefined}>{label}</Label>
      <ComboBox.InputGroup>
        <Input placeholder="Search time zone or location" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      {description && <Description>{description}</Description>}
      <ComboBox.Popover>
        <ListBox items={options} renderEmptyState={() => <p className="p-2 text-sm text-muted">No time zones found</p>}>
          {tz => (
            <ListBox.Item id={tz.value} textValue={tz.label}>
              {tz.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
});
