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
  onCancel,
  onConfirm,
}: {
  open: boolean;
  status?: 'danger' | 'warning';
  title: ReactNode;
  body: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Backdrop isOpen={open} onOpenChange={next => { if (!next && !pending) onCancel(); }}>
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status={status} />
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>{body}</AlertDialog.Body>
          <AlertDialog.Footer>
            <Button variant="tertiary" onPress={onCancel} isDisabled={pending}>
              {cancelLabel}
            </Button>
            <Button variant="danger" onPress={onConfirm} isDisabled={pending} isPending={pending}>
              {confirmLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
