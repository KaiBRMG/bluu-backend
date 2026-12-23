'use client';

import type { ReactNode } from 'react';
import { Card } from '@heroui/react';

/** Shared shell for the analytics charts: one surface, spacing and empty state. */
export function ChartCard({
  title, description, caveat, empty, emptyMessage = 'No data in this range.',
  children, className,
}: {
  title: string;
  description?: string;
  /** Shown as a caveat under the title — e.g. how a metric should be read. */
  caveat?: string;
  empty?: boolean;
  emptyMessage?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <Card.Header>
        <Card.Title>{title}</Card.Title>
        {description && <Card.Description>{description}</Card.Description>}
        {caveat && <p className="text-xs text-muted">{caveat}</p>}
      </Card.Header>
      <Card.Content>
        {empty ? <p className="py-16 text-center text-sm text-muted">{emptyMessage}</p> : children}
      </Card.Content>
    </Card>
  );
}
