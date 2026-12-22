'use client';

import { cn } from '@/lib/utils';
import { ACTION_BLUE } from '@/lib/actionBlue';

/**
 * The facet-rail primitive — a count-bearing row — used by Tasks' people rail.
 * Resources used it too until v2.0 Phase 2 moved that page to a HeroUI filter
 * bar. Shadcn-era: replaced when Tasks is redesigned in Phase 3.
 */

export interface Facet {
  value: string;
  label: string;
  count: number;
}

export function FacetButton({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number | null;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left',
        'text-sm transition-colors focus-visible:outline-none focus-visible:ring-2',
        active
          ? 'font-semibold text-white'
          : 'font-medium text-zinc-400 hover:bg-white/[0.055] hover:text-zinc-100',
      )}
      style={{
        backgroundColor: active ? `${ACTION_BLUE}26` : undefined,
        // Tailwind's ring colour token is neutral here; the focus ring is the
        // one Action Blue voice, same as every other focusable row in the app.
        ['--tw-ring-color' as string]: ACTION_BLUE,
      }}
    >
      <span className="truncate">{label}</span>
      {count !== null && (
        <span
          className={cn(
            'shrink-0 text-xs tabular-nums',
            active ? 'text-zinc-200' : 'text-zinc-400',
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
