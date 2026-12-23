'use client';

import type { ReactNode } from 'react';
import { AlertDialog, Button } from '@heroui/react';

/** A yes-or-no before something is lost. While `pending` it can be neither cancelled nor pressed again. */
export function ConfirmDialog({
  open,
  status = 'danger',
  title,
  body,
  cancelLabel,
  confirmLabel,
  pending = false,
  confirmDisabled = false,
  confirmVariant = 'danger',
  alternative,
  size = 'sm',
  onCancel,
  onConfirm,
}: {
  open: boolean;
  status?: 'accent' | 'danger' | 'warning';
  title: ReactNode;
  body: ReactNode;
  /** Omit for a notice with a single button. */
  cancelLabel?: string;
  confirmLabel: string;
  pending?: boolean;
  /** Confirm is not yet allowed — e.g. a name still to be typed. */
  confirmDisabled?: boolean;
  confirmVariant?: 'primary' | 'danger';
  /** A safer way to get what they want, e.g. archiving instead of deleting. */
  alternative?: { label: string; onPress: () => void };
  /** `md` when the body holds a list or a form. */
  size?: 'sm' | 'md';
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Backdrop
      isOpen={open}
      onOpenChange={next => { if (!next && !pending) onCancel(); }}
      // HeroUI's alert dialog ignores Escape unless told otherwise.
      isKeyboardDismissDisabled={pending}
    >
      <AlertDialog.Container size={size}>
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status={status} />
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>{body}</AlertDialog.Body>
          <AlertDialog.Footer>
            {cancelLabel && (
              <Button variant="tertiary" onPress={onCancel} isDisabled={pending}>
                {cancelLabel}
              </Button>
            )}
            {alternative && (
              <Button variant="secondary" onPress={alternative.onPress} isDisabled={pending}>
                {alternative.label}
              </Button>
            )}
            <Button variant={confirmVariant} onPress={onConfirm} isPending={pending} isDisabled={confirmDisabled}>
              {confirmLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
