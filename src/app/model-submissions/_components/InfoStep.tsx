'use client';

import { FieldError, Input, Label, ListBox, Select, Separator, TextField } from '@heroui/react';
import { countryCodes, getFlagEmoji } from '@/lib/countryData';
import { TextQuestion } from '@/components/public/FormFields';
import { dialCodeOf, type StepProps } from '../_lib/form';

export function InfoStep({ form, errors, set }: StepProps) {
  return (
    <>
      <TextQuestion
        label="Name"
        hint="Preferably your real name"
        autoComplete="name"
        value={form.name}
        onChange={(v) => set('name', v)}
        error={errors.name}
      />
      <TextQuestion
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={form.email}
        onChange={(v) => set('email', v)}
        error={errors.email}
      />
      <TextQuestion
        label="Telegram"
        prefix="@"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={form.telegram}
        onChange={(v) => set('telegram', v)}
        error={errors.telegram}
      />

      {/* The pair is an either/or, and this is the only thing that says so
          before the applicant presses Continue. */}
      <div className="-my-2 flex items-center gap-3 text-xs font-medium text-muted">
        <Separator className="flex-1" />
        Or
        <Separator className="flex-1" />
      </div>

      {/* The "one of the two" rule surfaces here rather than on Telegram: it can
          only fire when both boxes are empty, so the message belongs under the
          second of the pair, where the eye already is. */}
      <WhatsAppField form={form} error={errors.whatsapp || errors.contact} set={set} />
    </>
  );
}

function WhatsAppField({ form, error, set }: Pick<StepProps, 'form' | 'set'> & { error?: string }) {
  const dialCode = dialCodeOf(form.whatsappCountry);
  return (
    <TextField
      fullWidth
      type="tel"
      value={form.whatsappNumber}
      // Digits, spaces and the punctuation people type into a phone number.
      // Everything else is dropped as they type rather than failed at the end.
      onChange={(v) => set('whatsappNumber', v.replace(/[^\d\s()+-]/g, '').slice(0, 24))}
      isInvalid={!!error}
      validationBehavior="aria"
    >
      <Label>WhatsApp</Label>
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
        <Select
          aria-label="Country calling code"
          placeholder="Code"
          value={form.whatsappCountry || null}
          onChange={(key) => { if (typeof key === 'string') set('whatsappCountry', key); }}
          isInvalid={!!error}
        >
          <Select.Trigger className="h-full items-center">
            <Select.Value className="text-base sm:text-sm">
              {({ isPlaceholder, defaultChildren }) => (isPlaceholder ? defaultChildren : (
                <span className="flex items-center gap-1.5 tabular-nums">
                  <span aria-hidden>{getFlagEmoji(form.whatsappCountry)}</span>
                  {dialCode}
                </span>
              ))}
            </Select.Value>
            <Select.Indicator />
          </Select.Trigger>
          {/* Wider than its button, which would cut every country name off. */}
          <Select.Popover className="w-[min(22rem,calc(100vw-2.5rem))]" placement="bottom start">
            <ListBox items={countryCodes}>
              {(c) => (
                // `textValue` is what typing ahead matches on: the name, not the
                // flag that leads the row.
                <ListBox.Item id={c.code} textValue={c.name} className="min-h-11 text-base sm:min-h-9 sm:text-sm">
                  <span aria-hidden>{getFlagEmoji(c.code)}</span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="text-muted tabular-nums">{c.dialCode}</span>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              )}
            </ListBox>
          </Select.Popover>
        </Select>
        <Input inputMode="tel" autoComplete="tel-national" placeholder="82 123 4567" className="tabular-nums" />
      </div>
      <FieldError>{error}</FieldError>
    </TextField>
  );
}
