'use client';

import type { Key } from 'react';
import { ComboBox, Description, Input, Label, ListBox, Tag, TagGroup } from '@heroui/react';

export interface MultiOption {
  value: string;
  label: string;
}

/**
 * A searchable multi-select where the stored value differs from the label
 * (a user's uid vs their name, a group id vs its name), on HeroUI's ComboBox.
 * The chosen items sit under the field as removable tags.
 */
export function OptionMultiSelect({
  label,
  options,
  value,
  onChange,
  placeholder = 'Search…',
  emptyText = 'No results.',
  description,
  isRequired,
  isInvalid,
}: {
  label: string;
  options: MultiOption[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  emptyText?: string;
  description?: string;
  isRequired?: boolean;
  isInvalid?: boolean;
}) {
  const labelFor = (v: string) => options.find(o => o.value === v)?.label ?? v;

  return (
    <div className="flex flex-col gap-2">
      <ComboBox
        fullWidth
        selectionMode="multiple"
        value={value}
        onChange={keys => onChange(Array.isArray(keys) ? keys.map(String) : [])}
        isRequired={isRequired}
        isInvalid={isInvalid}
        validationBehavior="aria"
      >
        <Label>{label}</Label>
        <ComboBox.InputGroup>
          <Input placeholder={placeholder} />
          <ComboBox.Trigger />
        </ComboBox.InputGroup>
        {description && <Description>{description}</Description>}
        <ComboBox.Popover>
          <ListBox
            selectionMode="multiple"
            items={options}
            renderEmptyState={() => <p className="p-2 text-sm text-muted">{emptyText}</p>}
          >
            {option => (
              <ListBox.Item id={option.value} textValue={`${option.label} ${option.value}`}>
                {option.label}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            )}
          </ListBox>
        </ComboBox.Popover>
      </ComboBox>

      {value.length > 0 && (
        <TagGroup
          aria-label={`Selected ${label.toLowerCase()}`}
          size="sm"
          onRemove={(keys: Set<Key>) => onChange(value.filter(v => !keys.has(v)))}
        >
          <TagGroup.List>
            {value.map(v => (
              <Tag key={v} id={v} textValue={labelFor(v)}>
                {labelFor(v)}
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
      )}
    </div>
  );
}
