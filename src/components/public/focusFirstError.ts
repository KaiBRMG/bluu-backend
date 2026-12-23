/**
 * Moves to the first refused question after Continue, rather than leaving the
 * reader to hunt for it. Waits a frame, so the errors are on the page.
 */
export function focusFirstError() {
  window.requestAnimationFrame(() => {
    const field = document.querySelector<HTMLElement>('main [data-invalid="true"]');
    const control = field?.matches('input, textarea, button')
      ? field
      : field?.querySelector<HTMLElement>('button, input:not([tabindex="-1"]), textarea');
    (control ?? field ?? document.querySelector('main [role="alert"]'))?.scrollIntoView({ block: 'center' });
    control?.focus({ preventScroll: true });
  });
}
