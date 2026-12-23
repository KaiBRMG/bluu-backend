'use client';

import { FieldError, InputGroup, Label, TextField } from '@heroui/react';

/** What was typed as dollars, or `NaN` when it is empty or not an amount. */
export function parseMoney(text: string): number {
  const clean = text.replace(/[$,\s]/g, '');
  return /^\d*\.?\d*$/.test(clean) && /\d/.test(clean) ? Number(clean) : NaN;
}

/** An amount in dollars, kept as typed so a half-typed figure is never rewritten. Read it with `parseMoney`. */
export function MoneyField({ label, value, onChange, isRequired, isInvalid, isDisabled, error }: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  isRequired?: boolean;
  isInvalid?: boolean;
  isDisabled?: boolean;
  error?: string;
}) {
  return (
    <TextField
      fullWidth validationBehavior="aria" inputMode="decimal" autoComplete="off"
      value={value} onChange={onChange} isRequired={isRequired} isInvalid={isInvalid} isDisabled={isDisabled}
    >
      <Label>{label}</Label>
      <InputGroup fullWidth variant="secondary">
        <InputGroup.Prefix className="text-muted">$</InputGroup.Prefix>
        <InputGroup.Input className="tabular-nums" />
      </InputGroup>
      <FieldError>{error}</FieldError>
    </TextField>
  );
}
