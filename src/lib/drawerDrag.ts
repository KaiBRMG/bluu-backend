/**
 * Spread onto `Drawer.Dialog` to switch drag-to-dismiss off, for a drawer that
 * can refuse to close: a refused drag leaves it where it was dragged.
 *
 * HeroUI 3.2.9 spreads its drag handlers before the caller's props, so this
 * replaces the drag start. Check it again when HeroUI is upgraded.
 */
export const NO_DRAG = { onPointerDown: () => {} };
