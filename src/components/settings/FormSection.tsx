'use client';

import type { ReactNode } from 'react';
import { Button, Skeleton } from '@heroui/react';

/**
 * The Form pattern's parts (REDESIGN.md §4.4: sections → fields → save, with
 * unsaved changes shown), shared by the two Settings tabs: the section, its
 * loading skeleton and the save bar. The draft behind them is `useServerDraft`.
 *
 * Kept beside the forms rather than in `components/` until a second page needs
 * them: shared compositions are extracted at a phase's simplify pass (§3.8).
 */

/** Heading and explanation on the left, fields on the right — shared with the skeleton. */
const COLUMNS = 'grid gap-x-10 gap-y-4 lg:grid-cols-[15rem_minmax(0,1fr)]';

/** A titled group of fields: heading and explanation on the left, fields on the right. */
export function FormSection({
  title,
  description,
  stacked = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** Heading above the fields, for a container narrower than the page. */
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`${stacked ? 'flex flex-col gap-4' : COLUMNS} border-t border-separator py-8 first:border-t-0 first:pt-0`}>
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {description && <div className="text-sm text-muted">{description}</div>}
      </div>
      <div className="flex min-w-0 max-w-xl flex-col gap-5">{children}</div>
    </section>
  );
}

/**
 * A sectioned form while its data loads: three placeholder sections on the same
 * columns as `FormSection`. Each entry of `rows` is one placeholder in a
 * section's field column — a `field` (an input) or a `line` (a switch row).
 */
export function FormSkeleton({ rows = ['field', 'field'] }: { rows?: Array<'field' | 'line'> }) {
  return (
    <div className="flex flex-col gap-8" aria-busy="true">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className={COLUMNS}>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28 rounded-md" />
            <Skeleton className="h-3 w-40 rounded-md" />
          </div>
          <div className="flex max-w-xl flex-col gap-4">
            {rows.map((row, j) => (
              <Skeleton key={j} className={row === 'field' ? 'h-10 w-full rounded-xl' : 'h-6 w-full rounded-md'} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The save row. It sticks to the bottom of the page's scroll area, so a long
 * form never hides whether it has unsaved changes. Cancel only appears once
 * there is something to cancel; Save stays visible but disabled until then.
 */
export function SaveBar({
  dirty,
  saving,
  blockedReason,
  onCancel,
  onSave,
}: {
  dirty: boolean;
  saving: boolean;
  /**
   * Set when the form cannot be saved even though it changed. It replaces the
   * unsaved-changes line, so a disabled Save always says why.
   */
  blockedReason?: string;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 mt-2 flex items-center justify-end gap-3 border-t border-separator bg-background px-6 py-3">
      <span className="mr-auto text-sm text-muted" aria-live="polite">
        {dirty ? (blockedReason ?? 'You have unsaved changes.') : ''}
      </span>
      {dirty && (
        <Button variant="tertiary" onPress={onCancel} isDisabled={saving}>
          Cancel
        </Button>
      )}
      <Button variant="primary" onPress={onSave} isDisabled={!dirty || !!blockedReason || saving} isPending={saving}>
        {saving ? 'Saving…' : 'Save changes'}
      </Button>
    </div>
  );
}
