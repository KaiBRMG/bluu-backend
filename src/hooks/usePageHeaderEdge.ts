'use client';

import { useLayoutEffect, type CSSProperties, type RefObject } from 'react';

/**
 * Where the page header's lower edge is, for something drawn outside the frame:
 * the navigation progress line (REDESIGN.md §4.2). That line stays mounted in
 * `(main)/layout.tsx`, fixed at `--z-banner` so it draws above every overlay
 * (§3.7) — inside the header it would sit under a modal's backdrop. So the
 * header publishes its edge as two root custom properties, and the line reads
 * them. With no header mounted (onboarding, auth) the properties are absent and
 * the line falls back to the top of the window.
 */
const BOTTOM = '--page-header-bottom';
const LEFT = '--page-header-left';

/** Publish `ref`'s lower edge for as long as it is mounted. */
export function usePublishPageHeaderEdge(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    const publish = () => {
      const { bottom, left } = el.getBoundingClientRect();
      root.setProperty(BOTTOM, `${bottom}px`);
      root.setProperty(LEFT, `${left}px`);
    };
    publish();
    // The header's width changes whenever its left edge moves (the sidebar
    // collapsing, the window resizing), so watching its size is enough.
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty(BOTTOM);
      root.removeProperty(LEFT);
    };
  }, [ref]);
}

/** Fixed offsets that lay a line `height` px thick on the header's lower edge — or along the top without one. */
export function onPageHeaderEdge(height: number): CSSProperties {
  return { top: `calc(var(${BOTTOM}, ${height}px) - ${height}px)`, left: `var(${LEFT}, 0px)`, right: 0 };
}
