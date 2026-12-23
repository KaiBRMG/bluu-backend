'use client';

import { FieldError, Label, ListBox, Select } from '@heroui/react';
import { countryCodes } from '@/lib/countryData';
import { SEXUALITY_OPTIONS } from '@/lib/modelSubmissions';
import { ChoiceQuestion, QuestionGroup, TextQuestion } from '@/components/public/FormFields';
import type { Sexuality } from '@/types/modelSubmission';
import type { FormState, StepProps } from '../_lib/form';

const YES_NO = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] as const;

/**
 * Asked for as usernames, one box per platform, because a single free-text box
 * produced answers we then had to guess at: bare handles with no platform,
 * half-typed URLs, three accounts on one line. The schema turns each username
 * into the full profile URL that gets stored.
 */
const SOCIALS = [
  { key: 'socialInstagram', label: 'Instagram', prefix: '@' },
  { key: 'socialTwitter', label: 'Twitter', prefix: '@' },
  { key: 'socialReddit', label: 'Reddit', prefix: 'u/' },
] as const satisfies readonly { key: keyof FormState; label: string; prefix: string }[];

export function AboutStep({ form, errors, set, onHasOnlyFans }: StepProps & { onHasOnlyFans: (yes: boolean) => void }) {
  return (
    <>
      <ChoiceQuestion
        label="Do you already have an OnlyFans account that is linked to your identity?"
        options={YES_NO}
        value={form.hasOnlyFans === null ? '' : form.hasOnlyFans ? 'yes' : 'no'}
        onChange={(v) => onHasOnlyFans(v === 'yes')}
        error={errors.hasOnlyFans}
      />

      <TextQuestion
        label="Your age"
        hint="You must be 18+ to become a model."
        inputMode="numeric"
        className="tabular-nums"
        value={form.age}
        onChange={(v) => set('age', v.replace(/\D/g, '').slice(0, 3))}
        error={errors.age}
      />

      <QuestionGroup label="Where are you located?">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            fullWidth
            placeholder="Choose a country"
            value={form.country || null}
            onChange={(key) => { if (typeof key === 'string') set('country', key); }}
            isInvalid={!!errors.country}
            validationBehavior="aria"
          >
            <Label>Country</Label>
            <Select.Trigger>
              <Select.Value className="text-base sm:text-sm" />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox items={countryCodes}>
                {(c) => (
                  <ListBox.Item id={c.name} textValue={c.name} className="min-h-11 text-base sm:min-h-9 sm:text-sm">
                    {c.name}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                )}
              </ListBox>
            </Select.Popover>
            <FieldError>{errors.country}</FieldError>
          </Select>
          <TextQuestion label="City" value={form.city} onChange={(v) => set('city', v)} error={errors.city} />
        </div>
      </QuestionGroup>

      <ChoiceQuestion
        label="What is your sexuality?"
        options={SEXUALITY_OPTIONS}
        value={form.sexuality}
        onChange={(v) => set('sexuality', v as Sexuality)}
        error={errors.sexuality}
      />

      <QuestionGroup label="List all your social media pages" hint="At least one." error={errors.socials}>
        {SOCIALS.map(({ key, label, prefix }) => (
          <TextQuestion
            key={key}
            label={label}
            prefix={prefix}
            placeholder="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={form[key]}
            onChange={(v) => set(key, v)}
            error={errors[key]}
          />
        ))}
        <TextQuestion
          label="Anything else"
          rows={3}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="TikTok, Threads, a personal site — one per line"
          value={form.socialOther}
          onChange={(v) => set('socialOther', v)}
          error={errors.socialOther}
        />
      </QuestionGroup>
    </>
  );
}
