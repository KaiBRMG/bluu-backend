import confetti from 'canvas-confetti';

/** Theme tokens the confetti is drawn from; the library cannot read a class. */
const TOKENS = ['--accent', '--success', '--warning', '--danger', '--foreground'];

/** In front of a dialog (HeroUI overlays sit at 100000). */
export const CONFETTI_Z = 100002;

/** The token's current colour as hex, which is all the confetti library reads. */
function tokenHex(name: string): string {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  ctx.fillRect(0, 0, 1, 1);
  return `#${[...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export const confettiColours = () => TOKENS.map(tokenHex);

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One burst, for a once-ever completion (an application or an onboarding sent).
 * Nothing at all under reduced motion. Returns its cancel, for an effect.
 */
export function celebrateOnce(delayMs: number): () => void {
  if (prefersReducedMotion()) return () => {};
  const timer = window.setTimeout(() => {
    confetti({
      particleCount: 90,
      spread: 76,
      startVelocity: 38,
      gravity: 0.9,
      ticks: 180,
      origin: { y: 0.42 },
      colors: confettiColours(),
      disableForReducedMotion: true,
    });
  }, delayMs);
  return () => window.clearTimeout(timer);
}
