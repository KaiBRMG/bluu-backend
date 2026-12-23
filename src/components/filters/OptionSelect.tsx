'use client';

import { Label, ListBox, Select } from '@heroui/react';

export interface Option {
  value: string;
  label: string;
}

/**
 * One choice from a list. `onChange` only fires for a different value, so
 * re-picking the current one never stages an edit.
 */
export function OptionSelect({ label, 'aria-label': ariaLabel, value, options, onChange, placeholder, isRequired, isDisabled, isInvalid, variant = 'secondary', className }: {
  label?: string;
  'aria-label'?: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  isInvalid?: boolean;
  variant?: 'primary' | 'secondary';
  className?: string;
}) {
  return (
    <Select
      fullWidth
      aria-label={ariaLabel}
      variant={variant}
      className={className}
      value={value || null}
      onChange={next => { if (next !== null && String(next) !== value) onChange(String(next)); }}
      placeholder={placeholder}
      isRequired={isRequired}
      validationBehavior="aria"
      isDisabled={isDisabled}
      isInvalid={isInvalid}
    >
      {label && <Label>{label}</Label>}
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map(option => (
            <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
