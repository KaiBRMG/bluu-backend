'use client';

import type { ReactNode } from 'react';
import { Tooltip } from '@heroui/react';
import { cn } from '@/lib/utils';

/** Something that explains itself on hover or keyboard focus. The trigger is a `div`: never put it in a `p`. */
export function Hint({ hint, children, className }: { hint: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Tooltip delay={0}>
      <Tooltip.Trigger className={cn('inline-flex cursor-help items-center gap-1.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus', className)}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Content className="max-w-72">{hint}</Tooltip.Content>
    </Tooltip>
  );
}

/** A column label with a dotted underline that explains itself. */
export function HintedLabel({ label, hint, className }: { label: ReactNode; hint: string; className?: string }) {
  return <Hint hint={hint} className={cn('border-b border-dotted border-muted', className)}>{label}</Hint>;
}
