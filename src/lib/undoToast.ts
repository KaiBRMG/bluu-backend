import type { ReactNode } from 'react';
import { toast } from '@heroui/react';

/** A toast with an Undo that closes it first, so it cannot be pressed twice. */
export function undoToast(
  title: string,
  onUndo: () => void,
  { description, success, danger, timeout }: {
    description?: ReactNode;
    success?: boolean;
    /** Part of it failed; what did land can still be undone. */
    danger?: boolean;
    /** Milliseconds on screen, when the usual time is too short to decide in. */
    timeout?: number;
  } = {},
) {
  const show = danger ? toast.danger : success ? toast.success : toast;
  const id = show(title, {
    description,
    ...(timeout !== undefined && { timeout }),
    actionProps: {
      children: 'Undo',
      onPress: () => {
        toast.close(id);
        onUndo();
      },
    },
  });
}
