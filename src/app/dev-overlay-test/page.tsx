import { notFound } from 'next/navigation';
import { OverlayHarness } from './OverlayHarness';

/**
 * TEMPORARY (v2.0 Phase 0, deleted in Phase 2 — final-redesign.md Q-9).
 * Overlay coexistence test: Radix (shadcn) and React Aria (HeroUI) overlays on
 * one page, and the z-stack of REDESIGN.md §3.7. Dev-only: 404 in production.
 * Reach it from the desktop shell (or any Electron UA — middleware gates
 * browsers) at /dev-overlay-test. Record results in final-redesign.md.
 */
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <OverlayHarness />;
}
