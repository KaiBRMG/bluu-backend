'use client';

import { Fragment, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Autocomplete, Button as PlainButton, Input as PlainInput } from 'react-aria-components';
import { Header, Label, ListBox, Popover, Skeleton, TextField, useFilter } from '@heroui/react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TokenOption {
  id: string;
  label: string;
  /** A 24px picture or icon, drawn in the list, in the token and in the closed field. */
  icon?: ReactNode;
  /** A second line in the list. Also searched. */
  detail?: string;
  /** Searched but never shown, such as an email address. */
  keywords?: string;
  /** Muted text at the end of the row, such as a head count. */
  meta?: ReactNode;
  /** Heading this option sits under. Options of one section must be adjacent. */
  section?: string;
  /** Sits under the option above it. */
  isIndented?: boolean;
}

export interface TokenPickerProps {
  /** Always names the control for assistive tech; drawn above it with `showLabel`. */
  label: string;
  showLabel?: boolean;
  options: TokenOption[];
  value: string[];
  /** Called once, when the picker closes, and only if the choice changed. */
  onChange: (value: string[]) => void;
  /** `one` closes on the first choice, which replaces the one held. */
  mode?: 'many' | 'one';
  /** Whether what is held can be taken away without choosing something else. */
  isClearable?: boolean;
  /** Describes a held value that is not on offer, such as an archived person. */
  resolve?: (id: string) => TokenOption | undefined;
  /** Lets a new label be coined. It is chosen straight away; its id is the label. */
  onCreate?: (label: string) => void;
  /** The closed field with nothing chosen. */
  placeholder?: ReactNode;
  searchPlaceholder?: string;
  hint?: string;
  emptyText?: string;
  description?: ReactNode;
  errorMessage?: ReactNode;
  isInvalid?: boolean;
  isRequired?: boolean;
  isDisabled?: boolean;
  /** Ignores presses but keeps focus, for while a change is being saved. */
  isReadOnly?: boolean;
  isLoading?: boolean;
  /** Replaces the tokens in the closed field. */
  summary?: ReactNode;
  /** `bare` draws no field: `summary` is itself what is pressed. */
  appearance?: 'field' | 'bare';
  /** Match the fields beside it. */
  variant?: 'primary' | 'secondary';
  id?: string;
  className?: string;
}

const CREATE = '\u0000create';
const MIN_WIDTH = 320;

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');
const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** The name beside it says who it is, so initials are not read out as well. */
function Icon({ children }: { children: ReactNode }) {
  return children ? <span aria-hidden className="contents">{children}</span> : null;
}

function Token({ option, onRemove }: { option: TokenOption; onRemove?: () => void }) {
  return (
    <span
      className={cn(
        'flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-foreground/10 text-sm text-foreground',
        option.icon ? 'pl-0.5' : 'pl-2.5',
        onRemove ? 'pr-1' : 'pr-2.5',
      )}
    >
      <Icon>{option.icon}</Icon>
      <span className="truncate">{option.label}</span>
      {onRemove && (
        <PlainButton
          aria-label={`Remove ${option.label}`}
          onPress={onRemove}
          className="flex size-6 shrink-0 cursor-(--cursor-interactive) items-center justify-center rounded-full text-muted outline-none hover:text-foreground focus-visible:status-focused"
        >
          <X className="size-3.5" aria-hidden />
        </PlainButton>
      )}
    </span>
  );
}

function OptionRow({ option }: { option: TokenOption }) {
  return (
    <ListBox.Item id={option.id} textValue={option.label} className={cn('data-[focus-visible=true]:bg-default data-[focus-visible=true]:ring-inset', option.isIndented && 'pl-8')}>
      <Icon>{option.icon}</Icon>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{option.label}</span>
        {option.detail && <span className="truncate text-xs text-muted">{option.detail}</span>}
      </span>
      {option.meta != null && <span className="shrink-0 text-xs tabular-nums text-muted">{option.meta}</span>}
    </ListBox.Item>
  );
}

/**
 * The one way to choose people, creators, groups or labels (DESIGN.md, Token
 * Picker). It opens over the control it belongs to: what is chosen sits in the
 * search row as removable tokens, and the list below holds only what is left.
 *
 * Choices are kept here while it is open and handed over when it closes, by any
 * route. A caller that saves on change therefore makes one write for a whole
 * pass, and the page beneath does not move while someone is choosing.
 *
 * People, creators and groups have wrappers that know their pictures:
 * `PersonPicker`, `CreatorCombobox` and `GroupSelect`.
 */
export function TokenPicker({
  label,
  showLabel = false,
  options,
  value,
  onChange,
  mode = 'many',
  isClearable = true,
  resolve,
  onCreate,
  placeholder = 'None',
  searchPlaceholder = 'Search…',
  hint = mode === 'many' ? 'Select as many as you like' : 'Select one',
  emptyText = 'No matches.',
  description,
  errorMessage,
  isInvalid = !!errorMessage,
  isRequired,
  isDisabled,
  isReadOnly,
  isLoading,
  summary,
  appearance = 'field',
  variant = 'primary',
  id,
  className,
}: TokenPickerProps) {
  const { contains } = useFilter({ sensitivity: 'base' });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const valueId = useId();
  const noteId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<string[]>([]);

  // The cursor sits after the last token, so a long row stays scrolled to it.
  useLayoutEffect(() => {
    if (isOpen && rowRef.current) rowRef.current.scrollTop = rowRef.current.scrollHeight;
  }, [isOpen, draft.length]);

  const describe = (key: string): TokenOption =>
    options.find(option => option.id === key) ?? resolve?.(key) ?? { id: key, label: key };

  const open = () => {
    if (isReadOnly) return;
    const trigger = triggerRef.current;
    setBox({ width: trigger?.offsetWidth ?? 0, height: trigger?.offsetHeight ?? 0 });
    setDraft(value);
    setQuery('');
    setIsOpen(true);
  };
  const close = (next: string[]) => {
    setIsOpen(false);
    if (!same(next, value)) onChange(next);
  };

  const choose = (key: string) => {
    if (mode === 'one') return close([key]);
    setDraft([...draft, key]);
    setQuery('');
    inputRef.current?.focus();
  };
  const remove = (key: string) => {
    setDraft(draft.filter(held => held !== key));
    inputRef.current?.focus();
  };

  const typed = tidy(query);
  const left = options.filter(
    option =>
      !draft.includes(option.id) &&
      (!typed || contains(`${option.label} ${option.detail ?? ''} ${option.keywords ?? ''}`, typed)),
  );
  const isNew =
    !!onCreate && !!typed && ![...options.map(option => option.label), ...draft].some(name => name.toLowerCase() === typed.toLowerCase());

  const act = (key: string) => {
    if (key !== CREATE) return choose(key);
    choose(typed);
    onCreate?.(typed);
  };

  // Captured on the row: a handler on the field itself would swallow Escape.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Backspace' && event.target === inputRef.current && !query && isClearable && draft.length > 0) remove(draft[draft.length - 1]);
  };

  // Consecutive options of one section share a heading.
  const groups: { section?: string; options: TokenOption[] }[] = [];
  for (const option of left) {
    const last = groups[groups.length - 1];
    if (last && last.section === option.section) last.options.push(option);
    else groups.push({ section: option.section, options: [option] });
  }

  const isBare = appearance === 'bare';
  const note = isInvalid && errorMessage ? errorMessage : description;

  let shown: ReactNode = summary;
  if (shown === undefined) {
    if (value.length === 0) shown = <span className="truncate text-field-placeholder">{placeholder}</span>;
    else if (mode === 'many') shown = value.map(key => <Token key={key} option={describe(key)} />);
    else {
      const held = describe(value[0]);
      shown = <><Icon>{held.icon}</Icon><span className="truncate">{held.label}</span></>;
    }
  }

  return (
    <div
      id={id}
      data-invalid={isInvalid || undefined}
      className={cn('select min-w-0', variant === 'secondary' && 'select--secondary', className)}
    >
      {/* The label is not tied with `for`: that would replace the chosen names as the button's name. */}
      <Label id={labelId} isRequired={isRequired} isInvalid={isInvalid} className={cn(!showLabel && 'sr-only')}>
        {label}
      </Label>

      <Popover isOpen={isOpen} onOpenChange={next => (next ? open() : close(draft))}>
        <PlainButton
          ref={triggerRef}
          isDisabled={isDisabled}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-describedby={note ? noteId : undefined}
          // Hidden while the picker covers it, so its corners do not show behind.
          className={cn(
            isOpen && 'opacity-0',
            isBare
              ? 'flex w-fit cursor-(--cursor-interactive) items-center rounded-full p-0.5 outline-none transition-colors hover:bg-default/50 focus-visible:status-focused disabled:status-disabled motion-reduce:transition-none'
              : 'select__trigger w-full items-center py-1',
          )}
        >
          <span id={valueId} className={cn('flex min-w-0 items-center gap-1.5', !isBare && 'min-h-7 flex-1 text-left', !isBare && mode === 'many' && 'flex-wrap')}>
            {shown}
          </span>
          {!isBare && <ChevronDown className="select__indicator size-4" aria-hidden />}
        </PlainButton>

        {/* Pulled up by the control's own height, so it opens over it. */}
        <Popover.Content
          placement="bottom start"
          offset={-box.height}
          className="flex flex-col overflow-hidden rounded-2xl"
          style={{ width: Math.max(box.width, MIN_WIDTH) }}
        >
          <Popover.Dialog aria-label={label} className="flex min-h-0 flex-col p-0">
            <Autocomplete inputValue={query} onInputChange={setQuery}>
              <div
                ref={rowRef}
                className="flex max-h-36 shrink-0 cursor-text flex-wrap items-center gap-1.5 overflow-y-auto border-b border-separator bg-surface-secondary p-2"
                onClick={() => inputRef.current?.focus()}
                onKeyDownCapture={onKeyDown}
              >
                {draft.map(key => (
                  <Token key={key} option={describe(key)} onRemove={isClearable ? () => remove(key) : undefined} />
                ))}
                <TextField autoFocus aria-label={`Search ${label.toLowerCase()}`} className="min-w-24 flex-1">
                  <PlainInput
                    ref={inputRef}
                    placeholder={draft.length === 0 ? searchPlaceholder : undefined}
                    className="h-7 w-full bg-transparent px-1.5 text-sm text-foreground outline-none placeholder:text-field-placeholder"
                  />
                </TextField>
              </div>

              <p className="shrink-0 px-3.5 pt-2.5 pb-1 text-xs font-medium text-muted">{hint}</p>

              {isLoading ? (
                <div role="status" aria-label="Loading" className="flex flex-col gap-2 px-3 pt-1 pb-3">
                  {[0, 1, 2].map(row => <Skeleton key={row} className="h-7 rounded-xl" />)}
                </div>
              ) : (
                <ListBox
                  aria-label={label}
                  className="max-h-72 min-h-0 overflow-y-auto px-1.5 pb-1.5"
                  onAction={key => act(String(key))}
                  renderEmptyState={() => (
                    <p className="px-2 py-1.5 text-sm text-muted">{!typed && options.length > 0 ? 'Everything is selected.' : emptyText}</p>
                  )}
                >
                  {groups.map((group, index) =>
                    group.section ? (
                      <ListBox.Section key={group.section}>
                        <Header>{group.section}</Header>
                        {group.options.map(option => <OptionRow key={option.id} option={option} />)}
                      </ListBox.Section>
                    ) : (
                      <Fragment key={index}>
                        {group.options.map(option => <OptionRow key={option.id} option={option} />)}
                      </Fragment>
                    ),
                  )}
                  {isNew && (
                    <ListBox.Item id={CREATE} textValue={`Create ${typed}`} className="data-[focus-visible=true]:bg-default data-[focus-visible=true]:ring-inset">
                      <Plus className="size-4 text-muted" aria-hidden />
                      <span className="truncate">Create “{typed}”</span>
                    </ListBox.Item>
                  )}
                </ListBox>
              )}
            </Autocomplete>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>

      {note && (
        <p id={noteId} className={cn('text-xs', isInvalid && errorMessage ? 'text-danger-soft-foreground' : 'text-muted')}>
          {note}
        </p>
      )}
    </div>
  );
}
