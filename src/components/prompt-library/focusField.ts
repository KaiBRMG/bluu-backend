/**
 * Moves focus to the first field a failed submit should fix. The id is on the
 * field's wrapper (or on the control itself), since React Aria owns the ids of
 * the inputs it renders.
 */
export function focusField(id: string): void {
  const el = document.getElementById(id);
  (el?.querySelector<HTMLElement>('input, [role="row"], [contenteditable="true"]') ?? el?.querySelector('button') ?? el)?.focus();
}
