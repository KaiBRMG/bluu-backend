'use client';

import { cn } from '@/lib/utils';
import { BrandLogo } from '@/components/public/BrandLogo';

interface ShellProps {
  children: React.ReactNode;
  /** Right side of the masthead — who is signed in, and (outside the task room) a sign-out. */
  aside?: React.ReactNode;
  /** `narrow` for the gate, `wide` for the task room, which lays out its own column. */
  width?: 'narrow' | 'default' | 'wide';
}

const WIDTH = { narrow: 'max-w-md', default: 'max-w-3xl', wide: 'max-w-6xl' } as const;

/**
 * The page frame: the masthead and one column.
 *
 * The masthead is pinned (`h-16`, opaque — content scrolls under it) and shows in
 * the task room too: the logo and who is signed in are then in every frame of the
 * screen recording, wherever the candidate has scrolled. The room's clock band
 * pins directly below it (`Countdown`: `top-16`, `lg:top-24`).
 */
export function Shell({ children, aside, width = 'default' }: ShellProps) {
  return (
    <main className="notranslate min-h-dvh bg-background text-foreground" translate="no">
      <header className="sticky top-0 z-30 border-b border-separator bg-background">
        <div className={cn('mx-auto flex h-16 w-full items-center justify-between gap-4 px-5 sm:px-8', WIDTH[width])}>
          <BrandLogo className="h-8 shrink-0 self-center" />
          {aside}
        </div>
      </header>
      {/* Fills the screen below the masthead, so a page can centre itself in what is left (the gate). */}
      <div className={cn('mx-auto flex min-h-[calc(100dvh-4rem)] w-full flex-col', width !== 'wide' && `px-5 sm:px-8 ${WIDTH[width]}`)}>
        {children}
      </div>
    </main>
  );
}
