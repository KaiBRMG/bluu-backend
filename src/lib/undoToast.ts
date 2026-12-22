import { toast } from '@heroui/react';

/** A toast with an Undo that closes it first, so it cannot be pressed twice. */
export function undoToast(
  title: string,
  onUndo: () => void,
  { description, success }: { description?: string; success?: boolean } = {},
) {
  const show = success ? toast.success : toast;
  const id = show(title, {
    description,
    actionProps: {
      children: 'Undo',
      onPress: () => {
        toast.close(id);
        onUndo();
      },
    },
  });
}
