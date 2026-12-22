'use client';

import { useState } from 'react';
import { ComboBox, Description, FieldError, Input, Label, ListBox, Tag, TagGroup, type Key } from '@heroui/react';
import { Plus } from 'lucide-react';

export function normaliseLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** The key of the "Create …" row; no label can contain the NUL it starts with. */
const CREATE = '\u0000create';

/** The options that match what is typed, and whether it is genuinely new. */
function useLabelDraft(options: string[]) {
  const [draft, setDraft] = useState('');
  const typed = normaliseLabel(draft);
  const lower = typed.toLowerCase();
  const isNew = typed.length > 0 && !options.some(o => o.toLowerCase() === lower);
  const matches = lower ? options.filter(o => o.toLowerCase().includes(lower)) : options;
  return { draft, setDraft, typed, isNew, matches };
}

function Options({ matches, typed, isNew }: { matches: string[]; typed: string; isNew: boolean }) {
  return (
    <>
      {isNew && (
        <ListBox.Item id={CREATE} textValue={typed}>
          <Plus className="size-4" aria-hidden />
          Create “{typed}”
        </ListBox.Item>
      )}
      {matches.map(option => (
        <ListBox.Item key={option} id={option} textValue={option}>
          {option}
          <ListBox.ItemIndicator />
        </ListBox.Item>
      ))}
    </>
  );
}

/**
 * Pick an existing label or coin a new one in the same control. The "create"
 * row only appears once what has been typed is genuinely new.
 */
export function CategoryPicker({
  options,
  value,
  onChange,
  onCreate,
  error,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  onCreate: (value: string) => Promise<void> | void;
  error?: string;
}) {
  // A just-created value is listed before the taxonomy has caught up.
  const all = value && !options.includes(value) ? [value, ...options] : options;
  const { draft, setDraft, typed, isNew, matches } = useLabelDraft(all);
  const [editing, setEditing] = useState(false);

  const select = async (key: Key | null) => {
    setEditing(false);
    setDraft('');
    if (key === null) return;
    if (key !== CREATE) return onChange(String(key));
    const label = typed;
    onChange(label);
    await onCreate(label);
  };

  return (
    <ComboBox
      fullWidth
      isRequired
      isInvalid={!!error}
      validationBehavior="aria"
      allowsEmptyCollection
      menuTrigger="focus"
      value={value || null}
      onChange={key => void select(key as Key | null)}
      inputValue={editing ? draft : value}
      onInputChange={text => {
        setDraft(text);
        setEditing(true);
      }}
      onOpenChange={open => {
        if (!open) {
          setEditing(false);
          setDraft('');
        }
      }}
    >
      <Label>Category</Label>
      <ComboBox.InputGroup>
        <Input placeholder="Choose or create a category" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <FieldError>{error}</FieldError>
      <ComboBox.Popover>
        <ListBox renderEmptyState={() => <p className="p-3 text-sm text-muted">No categories yet — type one to create it.</p>}>
          <Options matches={editing ? matches : all} typed={typed} isNew={editing && isNew} />
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}

/**
 * Multi-select sibling of CategoryPicker. Selected tags are removable chips
 * beneath the control, so the selection is readable without opening the list.
 */
export function TagPicker({
  options,
  value,
  onChange,
  onCreate,
}: {
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  onCreate: (value: string) => Promise<void> | void;
}) {
  const all = [...value.filter(v => !options.includes(v)), ...options];
  const { draft, setDraft, typed, isNew, matches } = useLabelDraft(all);

  const select = async (keys: Key[]) => {
    const creating = keys.includes(CREATE);
    const next = keys.filter(k => k !== CREATE).map(String);
    setDraft('');
    if (!creating) return onChange(next);
    const label = typed;
    onChange([...next, label]);
    await onCreate(label);
  };

  return (
    <div className="flex flex-col gap-2">
      <ComboBox
        fullWidth
        allowsEmptyCollection
        menuTrigger="focus"
        selectionMode="multiple"
        value={value}
        onChange={keys => void select(keys as Key[])}
        inputValue={draft}
        onInputChange={setDraft}
      >
        <Label>Tags</Label>
        <ComboBox.InputGroup>
          <Input placeholder="Choose or create tags" />
          <ComboBox.Trigger />
        </ComboBox.InputGroup>
        <Description>Optional.</Description>
        <ComboBox.Popover>
          <ListBox
            selectionMode="multiple"
            renderEmptyState={() => <p className="p-3 text-sm text-muted">No tags yet — type one to create it.</p>}
          >
            <Options matches={matches} typed={typed} isNew={isNew} />
          </ListBox>
        </ComboBox.Popover>
      </ComboBox>

      {value.length > 0 && (
        <TagGroup aria-label="Chosen tags" onRemove={keys => onChange(value.filter(v => !keys.has(v)))}>
          <TagGroup.List className="flex flex-wrap gap-1.5">
            {value.map(tag => (
              <Tag key={tag} id={tag} textValue={tag}>
                {tag}
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
      )}
    </div>
  );
}
