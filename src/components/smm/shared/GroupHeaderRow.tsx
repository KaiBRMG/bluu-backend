'use client';

import type { ReactNode } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { Button } from '@heroui/react';
import { cn } from '@/lib/utils';

/**
 * A collapsible group-header row inside a `PlainTable`, shared by every grouped
 * SMM table. Nest a sub-group by indenting through `buttonClassName`.
 */
export function GroupHeaderRow({ open, onToggle, colSpan, children, buttonClassName, isDisabled }: {
  open: boolean;
  onToggle: () => void;
  colSpan: number;
  children: ReactNode;
  buttonClassName?: string;
  isDisabled?: boolean;
}) {
  return (
    <tr className="table__row">
      <td className="table__cell p-0" colSpan={colSpan}>
        <Button
          fullWidth
          variant="ghost"
          className={cn('justify-start', buttonClassName)}
          aria-expanded={open}
          isDisabled={isDisabled}
          onPress={onToggle}
        >
          <ChevronRightIcon className={cn('size-4 shrink-0 text-muted transition-transform', open && 'rotate-90')} />
          {children}
        </Button>
      </td>
    </tr>
  );
}
