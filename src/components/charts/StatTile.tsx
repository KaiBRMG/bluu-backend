'use client';

import type { ReactNode } from 'react';
import { Card } from '@heroui/react';

/** One headline figure with what it is measured over underneath. */
export function StatTile({ label, value, hint }: {
  label: string;
  value: ReactNode;
  hint: ReactNode;
}) {
  return (
    <Card className="min-w-0 gap-1">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="min-w-0 text-xs text-muted">{hint}</span>
    </Card>
  );
}
