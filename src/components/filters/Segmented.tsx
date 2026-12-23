'use client';

import type { ReactNode } from 'react';
import { ToggleButton, ToggleButtonGroup } from '@heroui/react';

/** One choice from two to four, all visible. Something is always chosen. */
export function Segmented<T extends string>({ value, options, onChange, size, isDisabled, fullWidth, ...label }: {
  value: T;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  isDisabled?: boolean;
  fullWidth?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  return (
    <ToggleButtonGroup
      {...label}
      selectionMode="single"
      disallowEmptySelection
      size={size}
      isDisabled={isDisabled}
      fullWidth={fullWidth}
      selectedKeys={[value]}
      onSelectionChange={keys => {
        const [next] = keys;
        if (next !== undefined && next !== value) onChange(next as T);
      }}
    >
      {options.map((option, i) => (
        <ToggleButton key={option.value} id={option.value}>
          {i > 0 && <ToggleButtonGroup.Separator />}
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
