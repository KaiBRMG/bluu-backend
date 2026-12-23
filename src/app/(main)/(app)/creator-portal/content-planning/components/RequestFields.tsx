'use client';

import { Plus, X } from 'lucide-react';
import { Button, FieldError, Input, Label, TextArea, TextField } from '@heroui/react';
import { DayField } from '@/components/filters/DayField';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { CONTENT_TYPES, type ContentRequest, type ContentRequestInput, type ContentType, type DescriptionRow } from '@/hooks/useContentPlan';

const TYPE_OPTIONS = CONTENT_TYPES.map(type => ({ value: type, label: type }));
const EMPTY_ROW: DescriptionRow = { qty: '', content: '' };

export function draftOf(request: ContentRequest | null): ContentRequestInput {
  return {
    contentType: request?.contentType ?? 'SFW',
    contentSummary: request?.contentSummary ?? '',
    description: request?.description.length ? request.description : [EMPTY_ROW],
    comment: request?.comment ?? '',
    dueDate: request?.dueDate?.split('T')[0] ?? '',
  };
}

export const filledRows = (rows: DescriptionRow[]) => rows.filter(row => row.qty.trim() || row.content.trim());

/** Everything about a request except whose it is, which cannot change once it exists. */
export function RequestFields({ draft, onChange, summaryMissing, isDisabled, autoFocus }: {
  draft: ContentRequestInput;
  onChange: (changes: Partial<ContentRequestInput>) => void;
  /** Set after a failed submit. */
  summaryMissing: boolean;
  isDisabled: boolean;
  autoFocus?: boolean;
}) {
  const rows = draft.description;
  const setRow = (index: number, changes: Partial<DescriptionRow>) =>
    onChange({ description: rows.map((row, i) => (i === index ? { ...row, ...changes } : row)) });

  return (
    <>
      <TextField
        fullWidth isRequired validationBehavior="aria" variant="secondary" autoFocus={autoFocus} isDisabled={isDisabled}
        isInvalid={summaryMissing && !draft.contentSummary.trim()}
        value={draft.contentSummary} onChange={contentSummary => onChange({ contentSummary })}
      >
        <Label>Summary</Label>
        <Input placeholder="Instagram content" />
        <FieldError>Say what is needed.</FieldError>
      </TextField>
      <div className="grid gap-4 sm:grid-cols-2">
        <OptionSelect
          label="Type" options={TYPE_OPTIONS} value={draft.contentType} isDisabled={isDisabled}
          onChange={type => onChange({ contentType: type as ContentType })}
        />
        <DayField label="Due date" value={draft.dueDate} isDisabled={isDisabled} onChange={dueDate => onChange({ dueDate })} />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">What to make</legend>
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-2">
            <TextField
              aria-label={`Quantity, line ${i + 1}`} variant="secondary" className="w-20 shrink-0" isDisabled={isDisabled}
              value={row.qty} onChange={qty => setRow(i, { qty })}
            >
              <Input placeholder="5" />
            </TextField>
            <TextField
              aria-label={`Content, line ${i + 1}`} variant="secondary" className="min-w-0 flex-1" isDisabled={isDisabled}
              value={row.content} onChange={content => setRow(i, { content })}
            >
              <Input placeholder="Selfies" />
            </TextField>
            <Button
              isIconOnly size="sm" variant="ghost" aria-label={`Remove line ${i + 1}`} isDisabled={isDisabled || rows.length === 1}
              onPress={() => onChange({ description: rows.filter((_, index) => index !== i) })}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          size="sm" variant="ghost" className="self-start" isDisabled={isDisabled}
          onPress={() => onChange({ description: [...rows, EMPTY_ROW] })}
        >
          <Plus className="size-4" aria-hidden /> Add line
        </Button>
      </fieldset>

      <TextField fullWidth variant="secondary" isDisabled={isDisabled} value={draft.comment} onChange={comment => onChange({ comment })}>
        <Label>Comment</Label>
        <TextArea rows={3} placeholder="Additional instructions, e.g. wear sunglasses and smile." />
      </TextField>
    </>
  );
}
