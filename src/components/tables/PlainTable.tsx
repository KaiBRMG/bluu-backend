import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A real table with HeroUI's table classes, for rows that hold their own
 * controls. HeroUI's `Table` is an arrow-key grid, which takes those controls
 * out of the Tab order; use it only for rows that are read or opened whole.
 */
export function PlainTable({ children, className, ...label }: {
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  return (
    <div className={cn('table-root table-root--primary', className)}>
      <div className="table__scroll-container">
        {/* eslint-disable-next-line no-restricted-syntax -- registered custom component */}
        <table className="table__content" {...label}>{children}</table>
      </div>
    </div>
  );
}
