'use client';

import type { ReactNode } from 'react';
import { Button } from '@heroui/react';

/**
 * The Form pattern's two parts (REDESIGN.md §4.4: sections → fields → save,
 * with unsaved changes shown), shared by the two Settings tabs.
 *
 * Kept beside the forms rather than in `components/` until a second page needs
 * them: shared compositions are extracted at a phase's simplify pass (§3.8).
 */

/** A titled group of fields: heading and explanation on the left, fields on the right. */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t border-separator py-8 first:border-t-0 first:pt-0 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {description && <div className="text-sm text-muted">{description}</div>}
      </div>
      <div className="flex min-w-0 max-w-xl flex-col gap-5">{children}</div>
    </section>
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
  canSave = true,
  onCancel,
  onSave,
}: {
  dirty: boolean;
  saving: boolean;
  /** False when the form cannot be saved even though it changed. */
  canSave?: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-6 mt-2 flex items-center justify-end gap-3 border-t border-separator bg-background px-6 py-3">
      <span className="mr-auto text-sm text-muted" aria-live="polite">
        {dirty ? 'You have unsaved changes.' : ''}
      </span>
      {dirty && (
        <Button variant="tertiary" onPress={onCancel} isDisabled={saving}>
          Cancel
        </Button>
      )}
      <Button variant="primary" onPress={onSave} isDisabled={!dirty || !canSave || saving} isPending={saving}>
        {saving ? 'Saving…' : 'Save changes'}
      </Button>
    </div>
  );
}
