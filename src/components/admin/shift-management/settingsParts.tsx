'use client';

import type { ReactNode } from 'react';
import { Description, FieldError, Input, Label, TextField } from '@heroui/react';
import { cn } from '@/lib/utils';

/** A settings section whose content needs the whole width: a table under its heading. */
export function WideSection({ title, description, action, children }: {
  title: string;
  description: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 border-t border-separator py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-medium text-foreground">{title}</h2>
          <p className="max-w-[70ch] text-sm text-muted">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * A whole number typed as text, so a half-typed or empty value is shown as
 * wrong instead of being corrected under the person's fingers.
 */
export function WholeNumberField({ label, hideLabel = false, value, onChange, error, description, isDisabled, className }: {
  label: string;
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Says what is accepted. Its presence marks the field invalid. */
  error?: string;
  description?: ReactNode;
  isDisabled?: boolean;
  className?: string;
}) {
  return (
    <TextField
      aria-label={hideLabel ? label : undefined}
      variant="secondary"
      value={value}
      onChange={onChange}
      isInvalid={!!error}
      validationBehavior="aria"
      isDisabled={isDisabled}
      className={className}
    >
      {!hideLabel && <Label>{label}</Label>}
      <Input inputMode="numeric" autoComplete="off" className={cn('tabular-nums', hideLabel ? 'w-20' : 'w-28')} />
      {error ? <FieldError>{error}</FieldError> : description && <Description>{description}</Description>}
    </TextField>
  );
}
