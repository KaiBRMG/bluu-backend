'use client';

import { useId, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CloseButton } from '@heroui/react';
import { cn } from '@/lib/utils';

/**
 * A card in the corner that waits for an answer without stealing focus
 * (DESIGN.md, the Corner Rule). It sits on `--z-banner`, above any open dialog,
 * so it is marked as top layer: without that, React Aria makes it inert and
 * reads a press on it as a press outside the dialog.
 */
export function CornerCard({ corner = 'top', icon: Icon, title, children, actions, onDismiss, dismissLabel = 'Dismiss' }: {
  corner?: 'top' | 'bottom';
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
}) {
  const id = useId();
  return (
    <section
      data-react-aria-top-layer="true"
      role="status"
      aria-labelledby={id}
      className={cn(
        'fixed right-6 z-[var(--z-banner)] flex w-88 max-w-[calc(100vw-3rem)] flex-col gap-4 rounded-3xl bg-overlay p-4 text-overlay-foreground shadow-overlay',
        corner === 'top' ? 'top-18' : 'bottom-6',
      )}
    >
      <div className="flex items-start gap-3">
        {Icon && (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-foreground" aria-hidden>
            <Icon className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-sm font-semibold">{title}</h2>
          {children && <div className="mt-1 text-sm text-muted">{children}</div>}
        </div>
        {onDismiss && <CloseButton aria-label={dismissLabel} onPress={onDismiss} />}
      </div>
      {actions && <div className="flex flex-wrap justify-end gap-2">{actions}</div>}
    </section>
  );
}
