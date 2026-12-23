'use client';

import type { Ref } from 'react';
import { SearchField } from '@heroui/react';

/** A search field with its own label for assistive tech. Used by the list and every picker in this window. */
export default function SearchInput({ label, value, onChange, variant = 'secondary', className, ref }: {
  /** Also the placeholder. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  variant?: 'primary' | 'secondary';
  className?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <SearchField fullWidth aria-label={label} variant={variant} value={value} onChange={onChange} className={className}>
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input ref={ref} placeholder={label} />
        <SearchField.ClearButton />
      </SearchField.Group>
    </SearchField>
  );
}
