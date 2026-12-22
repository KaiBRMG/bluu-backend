'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { EmptyState, Typography } from '@heroui/react';
import { cn } from '@/lib/utils';

/**
 * The empty and failed states of a page body (REDESIGN.md §4.6), on HeroUI's
 * `EmptyState`.
 *
 * One component for the three states a list can be in besides "has rows",
 * because the rules for each are easy to get wrong separately:
 *
 * - **Nothing exists yet:** say what will appear and offer the action that
 *   creates it (`action`).
 * - **Filtered to nothing:** say that filters are hiding results and offer
 *   *Clear filters*.
 * - **Failed:** say what failed and offer *Retry*. `tone="danger"` gives it
 *   `role="alert"`, so it is announced. A failed load must never render as an
 *   empty list, which is why this state has its own tone and not just copy.
 */
export function PageEmptyState({
  icon: Icon,
  title,
  description,
  action,
  tone = 'default',
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  /** A HeroUI Button (or two). */
  action?: ReactNode;
  tone?: 'default' | 'danger';
  className?: string;
}) {
  return (
    <EmptyState
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn('flex flex-col items-center gap-3 px-6 py-12 text-center', className)}
    >
      {Icon && (
        <span
          className={cn(
            'flex size-10 items-center justify-center rounded-full',
            tone === 'danger' ? 'bg-danger-soft text-danger-soft-foreground' : 'bg-default text-muted',
          )}
          aria-hidden
        >
          <Icon className="size-5" />
        </span>
      )}
      <div className="flex max-w-sm flex-col gap-1">
        <Typography type="body" weight="medium" align="center">
          {title}
        </Typography>
        {description && (
          <Typography type="body-sm" color="muted" align="center">
            {description}
          </Typography>
        )}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </EmptyState>
  );
}
