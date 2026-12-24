'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { CREATOR_NAV_ITEMS } from '../nav';
import { tapFeedback } from '../lib/haptics';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus';

/**
 * Mobile navigation: the four destinations in the thumb zone, one tap each.
 *
 * **The active tab is a shape, not a colour:** the bar across its top edge and a
 * heavier label. Hue alone does not separate it from its neighbours.
 */
export function CreatorBottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 flex select-none border-t border-separator bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      {CREATOR_NAV_ITEMS.map(({ shortTitle, href, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href} href={href} aria-current={active ? 'page' : undefined} onClick={() => tapFeedback()}
            className={cn('relative flex h-16 flex-1 flex-col items-center justify-center gap-1 active:bg-surface', FOCUS, active ? 'text-foreground' : 'text-muted')}
          >
            {active && <span aria-hidden className="absolute inset-x-3 top-0 h-0.5 rounded-b-full bg-accent" />}
            <Icon className="size-5 shrink-0" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
            <span className={cn('text-xs leading-none', active ? 'font-semibold' : 'font-medium')}>{shortTitle}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** The same destinations on Telegram Desktop and tablets. */
export function CreatorSidebar() {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-separator p-3 md:flex">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo/bluu_long.svg" alt="Bluu Rock" className="mx-3 mt-2 h-5 w-auto self-start" />
      <nav aria-label="Primary" className="flex flex-col gap-1">
        {CREATOR_NAV_ITEMS.map(({ title, href, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href} href={href} aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center gap-3 rounded-2xl px-3 text-sm', FOCUS,
                active ? 'bg-surface-secondary font-semibold' : 'text-muted hover:bg-surface hover:text-foreground',
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden /> {title}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
