'use client';

import { AlertDialog, Button } from '@heroui/react';

/**
 * Three-way guard shown when the user tries to navigate away with unsaved
 * changes: continue without saving, save first, or cancel and stay.
 */
export function UnsavedChangesDialog({ open, onCancel, onDiscard, onSave, saving = false }: {
  open: boolean;
  onCancel: () => void;
  onDiscard: () => void;
  onSave: () => void;
  saving?: boolean;
}) {
  return (
    <AlertDialog.Backdrop
      isOpen={open}
      onOpenChange={next => { if (!next && !saving) onCancel(); }}
      isKeyboardDismissDisabled={saving}
    >
      <AlertDialog.Container size="md">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status="warning" />
            <AlertDialog.Heading>Unsaved changes</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>You have unsaved changes. Do you want to save them before leaving?</AlertDialog.Body>
          <AlertDialog.Footer className="flex-wrap">
            <Button variant="tertiary" onPress={onCancel} isDisabled={saving}>Cancel</Button>
            <Button variant="outline" onPress={onDiscard} isDisabled={saving}>Continue without saving</Button>
            <Button onPress={onSave} isPending={saving}>Save</Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
