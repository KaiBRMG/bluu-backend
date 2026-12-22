'use client';

import { ChevronDown } from 'lucide-react';
import { Button, Chip, Dropdown, Label, type Selection } from '@heroui/react';

/** A filter value with the number of rows choosing it would produce. */
export interface Facet {
  value: string;
  label: string;
  count: number;
}

function toKeys(selection: Selection, all: Facet[]): string[] {
  return selection === 'all' ? all.map(f => f.value) : Array.from(selection, String);
}

/**
 * One facet of an Index filter bar as a menu button. Each item carries its
 * count, computed by the page against every *other* active filter, so the
 * number beside a value is how many rows choosing it produces. With `single`,
 * choosing the ticked value again clears it.
 */
export function FacetMenu({
  label,
  facets,
  selected,
  onChange,
  single = false,
}: {
  label: string;
  facets: Facet[];
  selected: string[];
  onChange: (values: string[]) => void;
  single?: boolean;
}) {
  return (
    <Dropdown>
      <Button variant={selected.length > 0 ? 'secondary' : 'tertiary'} className="shrink-0 gap-1.5">
        {label}
        {selected.length > 0 && !single && (
          <Chip size="sm" color="accent" variant="soft" className="tabular-nums">
            {selected.length}
          </Chip>
        )}
        <ChevronDown className="size-4 text-muted" aria-hidden />
      </Button>
      <Dropdown.Popover className="min-w-60" placement="bottom start">
        <Dropdown.Menu
          aria-label={`Filter by ${label.toLowerCase()}`}
          selectionMode={single ? 'single' : 'multiple'}
          selectedKeys={new Set(selected)}
          onSelectionChange={keys => onChange(toKeys(keys, facets))}
          className="max-h-80 overflow-y-auto"
        >
          {facets.map(f => (
            <Dropdown.Item key={f.value} id={f.value} textValue={f.label}>
              <Dropdown.ItemIndicator />
              <Label className="truncate">{f.label}</Label>
              <span className="ml-auto pl-4 text-xs tabular-nums text-muted">{f.count}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
