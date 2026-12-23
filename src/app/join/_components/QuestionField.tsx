'use client';

import { ChoiceQuestion, MultiChoiceQuestion, TextQuestion } from '@/components/public/FormFields';
import { MULTI_SEP, isRequired, maxLength, type Answers, type Question } from '@/lib/creatorOnboarding';

interface QuestionFieldProps {
  q: Question;
  answers: Answers;
  error?: string;
  onChange: (id: string, value: string) => void;
}

/** Latest date that makes someone 18 today — the date picker's ceiling. */
function adultCeiling(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}

/** Drops what a kind of answer can never contain, as it is typed. */
function clean(q: Question, v: string): string {
  if (q.kind === 'number') return v.replace(/[^\d.]/g, '');
  if (q.kind === 'money') return v.replace(/[^\d.,]/g, '');
  if (q.kind === 'handle') return v.replace(/^@+/, '').replace(/\s/g, '');
  return v;
}

/**
 * One question, rendered from its declaration in `lib/creatorOnboarding.ts`.
 *
 * A prefilled answer says where it came from in the hint, so a creator knows
 * why a box is already full and that it is theirs to correct.
 */
export function QuestionField({ q, answers, error, onChange }: QuestionFieldProps) {
  const value = answers[q.id] ?? '';
  const hint = [q.help, q.prefilled && value ? 'From your application — change it if it’s out of date.' : null]
    .filter(Boolean)
    .join(' ');
  const shared = { label: q.label, hint: hint || undefined, optional: !isRequired(q, answers), error };
  const options = q.options ?? [];

  if (q.kind === 'choice') {
    return (
      <ChoiceQuestion
        {...shared}
        options={options}
        value={value}
        onChange={(v) => onChange(q.id, v)}
        className={options.length > 3 ? 'grid-cols-1 gap-2.5 sm:grid-cols-2' : 'grid-cols-1 gap-2.5 sm:grid-cols-3'}
      />
    );
  }

  if (q.kind === 'multi') {
    return (
      <MultiChoiceQuestion
        {...shared}
        hint={hint || 'Choose all that apply.'}
        options={options}
        value={value ? value.split(MULTI_SEP) : []}
        // Keep the declared order, so the stored string reads the same however it was tapped.
        onChange={(next) => onChange(q.id, options.map((o) => o.value).filter((o) => next.includes(o)).join(MULTI_SEP))}
      />
    );
  }

  const isLink = q.id.toLowerCase().includes('link');
  const verbatim = q.kind === 'handle' || (isLink && q.kind === 'text');
  return (
    <TextQuestion
      {...shared}
      type={q.kind === 'date' ? 'date' : 'text'}
      rows={q.kind === 'textarea' ? (q.id === 'socials' ? 4 : 3) : undefined}
      inputMode={q.kind === 'number' ? 'numeric' : q.kind === 'money' ? 'decimal' : isLink ? 'url' : undefined}
      max={q.kind === 'date' ? adultCeiling() : undefined}
      maxLength={maxLength(q)}
      placeholder={q.placeholder}
      autoCapitalize={verbatim ? 'none' : undefined}
      autoCorrect={verbatim ? 'off' : undefined}
      spellCheck={q.kind === 'handle' ? false : undefined}
      prefix={q.prefix}
      suffix={q.suffix}
      className={q.kind === 'number' || q.kind === 'money' || q.kind === 'date' ? 'tabular-nums' : undefined}
      value={value}
      onChange={(v) => onChange(q.id, clean(q, v))}
    />
  );
}
