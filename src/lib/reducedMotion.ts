/** Whether the reader asked for less motion. Browser only: call it from an effect or a handler. */
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
