/**
 * The Windows and Apple marks. Lucide carries no brand marks, so these are
 * drawn here (Tabler's outlines, MIT) at Lucide's own stroke and grid.
 */
const PATHS = {
  win: [
    'M17.8 20l-12 -1.5c-1 -.1 -1.8 -.9 -1.8 -1.9v-9.2c0 -1 .8 -1.8 1.8 -1.9l12 -1.5c1.2 -.1 2.2 .8 2.2 1.9v12.1c0 1.2 -1.1 2.1 -2.2 1.9l0 .1',
    'M12 5l0 14',
    'M4 12l16 0',
  ],
  mac: [
    'M8.286 7.008c-3.216 0 -4.286 3.23 -4.286 5.92c0 3.229 2.143 8.072 4.286 8.072c1.165 -.05 1.799 -.538 3.214 -.538c1.406 0 1.607 .538 3.214 .538s4.286 -3.229 4.286 -5.381c-.03 -.011 -2.649 -.434 -2.679 -3.23c-.02 -2.335 2.589 -3.179 2.679 -3.228c-1.096 -1.606 -3.162 -2.113 -3.75 -2.153c-1.535 -.12 -3.032 1.077 -3.75 1.077c-.729 0 -2.036 -1.077 -3.214 -1.077',
    'M12 4a2 2 0 0 0 2 -2a2 2 0 0 0 -2 2',
  ],
} as const;

export type Platform = keyof typeof PATHS;

export function isPlatform(value: string): value is Platform {
  return value in PATHS;
}

export function PlatformMark({ platform, className = 'size-4' }: { platform: Platform; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor"
      strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden
    >
      {PATHS[platform].map(d => <path key={d} d={d} />)}
    </svg>
  );
}
