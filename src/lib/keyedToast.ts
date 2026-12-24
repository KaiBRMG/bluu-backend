import { toast, type HeroUIToastOptions } from '@heroui/react';

const open = new Map<string, string>();

/**
 * A toast with a name of the caller's choosing: raising the same name again
 * changes the toast on screen instead of adding a second one. HeroUI only hands
 * out its own ids. `timeout: 0` keeps it open.
 */
export function showKeyedToast(name: string, title: string, { timeout = 4000, ...options }: HeroUIToastOptions = {}) {
  const shown = open.get(name);
  const settings = { ...options, timeout };
  open.set(name, shown ? toast.update(shown, title, settings) : toast(title, settings));
}

export function closeKeyedToast(name: string) {
  const shown = open.get(name);
  if (shown) toast.close(shown);
  open.delete(name);
}
