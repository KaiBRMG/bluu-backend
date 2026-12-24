/**
 * The two u's of the Bluu wordmark, as real vector paths, for use at large
 * sizes. (`/logo/bluu_uu.svg` wraps a bitmap and goes soft when enlarged.)
 * Brand artwork, so it is drawn in the logo's own azure, which is brighter than
 * the interface accent. Decorative: the wordmark next to it carries the name.
 *
 * `drawn` makes the u's draw themselves once, left to right (globals.css, "The
 * v2.0 welcome"). Everywhere else the mark is static.
 */
const LOGO_AZURE = '#00b8ff';

export function BluuMark({ className, drawn }: { className?: string; drawn?: boolean }) {
  return (
    <svg viewBox="10 16 575 327" className={className} data-drawn={drawn || undefined} aria-hidden="true" focusable="false">
      <g fill="none" stroke={LOGO_AZURE} strokeWidth={59.4}>
        <path pathLength={1} d="M175 37 90.8 121.2A85.6 85.6 0 0 0 211.8 242.2L262 192" />
        <path pathLength={1} d="M441.5 39 357.8 121.2A85.6 85.6 0 0 0 478.8 242.2L563 158" />
      </g>
      <g fill={LOGO_AZURE}>
        <circle cx={43} cy={309} r={33} />
        <circle cx={296} cy={309} r={33} />
      </g>
    </svg>
  );
}
