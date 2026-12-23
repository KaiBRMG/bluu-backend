'use client';

import { useId } from 'react';
import { Checkbox, CheckboxGroup, Description, ErrorMessage, FieldError, Input, InputGroup, Label, Radio, RadioGroup, TextArea, TextField } from '@heroui/react';
import { cn } from '@/lib/utils';

/**
 * The fields of the long public forms (the model application and the personal
 * onboarding link). Read once, mostly on a phone, by someone who does not work
 * here: the hint sits above the box, where it is read before the answer, and
 * stays there when the answer is refused.
 *
 * Validation is ours alone (`validationBehavior="aria"`): the shared schema
 * decides on Continue, never the browser's own message on leaving a box.
 */
interface QuestionProps {
  label: string;
  /** A short line under the label. */
  hint?: string;
  optional?: boolean;
  error?: string;
}

function Caption({ label, hint, optional }: QuestionProps) {
  return (
    <>
      <Label>
        {label}{optional && <> <span className="font-normal text-muted">Optional</span></>}
      </Label>
      {/* `block`: HeroUI hides a description once its field is invalid, which
          would take the instruction away exactly when it is needed. */}
      {hint && <Description className="mb-1 block text-sm">{hint}</Description>}
    </>
  );
}

type NativeInput = Pick<React.InputHTMLAttributes<HTMLInputElement>,
  'placeholder' | 'inputMode' | 'autoComplete' | 'autoCapitalize' | 'autoCorrect' | 'maxLength' | 'max' | 'className'>;

export function TextQuestion({ label, hint, optional, error, value, onChange, type = 'text', spellCheck, prefix, suffix, rows, autoFocus, className, ...input }: QuestionProps & NativeInput & {
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'tel' | 'url' | 'date';
  spellCheck?: boolean;
  /**
   * A fixed lead-in the applicant does not type: `@` for a handle, `u/` for
   * Reddit. Showing it is what makes "just the username" self-evident. Hidden
   * from screen readers, which would read it as part of the answer.
   */
  prefix?: string;
  suffix?: string;
  /** Makes it a multi-line box. */
  rows?: number;
  autoFocus?: boolean;
}) {
  return (
    <TextField
      fullWidth
      type={type}
      value={value}
      onChange={onChange}
      autoFocus={autoFocus}
      isInvalid={!!error}
      validationBehavior="aria"
      spellCheck={spellCheck === undefined ? undefined : spellCheck ? 'true' : 'false'}
    >
      <Caption label={label} hint={hint} optional={optional} />
      {rows ? (
        <TextArea
          rows={rows}
          placeholder={input.placeholder}
          maxLength={input.maxLength}
          autoCapitalize={input.autoCapitalize}
          autoCorrect={input.autoCorrect}
          className={cn('resize-y', className)}
        />
      ) : prefix || suffix ? (
        <InputGroup fullWidth>
          {prefix && <InputGroup.Prefix aria-hidden>{prefix}</InputGroup.Prefix>}
          <InputGroup.Input {...input} className={className} />
          {suffix && <InputGroup.Suffix aria-hidden>{suffix}</InputGroup.Suffix>}
        </InputGroup>
      ) : (
        <Input {...input} className={className} />
      )}
      <FieldError>{error}</FieldError>
    </TextField>
  );
}

const CHOICE_CARD = 'mt-0 rounded-2xl border border-border transition-colors hover:bg-default data-[selected=true]:border-accent data-[selected=true]:bg-accent-soft';

/** One answer out of a few, each a card big enough for a thumb. */
export function ChoiceQuestion({ label, hint, optional, error, value, onChange, options, isDisabled, className }: QuestionProps & {
  /** Empty when unanswered. */
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  isDisabled?: boolean;
  /** The grid the cards sit in. */
  className?: string;
}) {
  return (
    <RadioGroup
      variant="secondary"
      value={value || null}
      onChange={onChange}
      isDisabled={isDisabled}
      isInvalid={!!error}
      validationBehavior="aria"
      className="gap-1"
    >
      <Caption label={label} hint={hint} optional={optional} />
      <div className={cn('mt-1 grid grid-cols-2 gap-3', className)}>
        {options.map((o) => (
          <Radio
            key={o.value}
            value={o.value}
            className={CHOICE_CARD}
          >
            <Radio.Content className="w-full px-4 py-3">
              <Radio.Control><Radio.Indicator /></Radio.Control>
              {o.label}
            </Radio.Content>
          </Radio>
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </RadioGroup>
  );
}

/** Any number of a few answers, in the same cards. */
export function MultiChoiceQuestion({ label, hint, optional, error, value, onChange, options }: QuestionProps & {
  value: string[];
  onChange: (value: string[]) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <CheckboxGroup variant="secondary" value={value} onChange={onChange} isInvalid={!!error} validationBehavior="aria" className="gap-1">
      <Caption label={label} hint={hint} optional={optional} />
      <div className="mt-1 flex flex-wrap gap-2">
        {options.map((o) => (
          <Checkbox key={o.value} value={o.value} className={CHOICE_CARD}>
            <Checkbox.Content className="w-full px-4 py-3">
              <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
              {o.label}
            </Checkbox.Content>
          </Checkbox>
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </CheckboxGroup>
  );
}

/** One question over several boxes: a place, a set of links, a set of photos. */
export function QuestionGroup({ label, hint, optional, error, children }: QuestionProps & { children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span id={`${id}-label`} className="text-sm font-medium">
          {label}{optional && <> <span className="font-normal text-muted">Optional</span></>}
        </span>
        {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
      {error && <ErrorMessage role="alert">{error}</ErrorMessage>}
    </div>
  );
}
