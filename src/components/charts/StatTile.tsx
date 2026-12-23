'use client';

import type { ReactNode } from 'react';
import { Card } from '@heroui/react';

/** One headline figure with what it is measured over underneath. */
export function StatTile({ label, value, hint }: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <Card className="min-w-0 gap-1">
      <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      {hint && <span className="min-w-0 text-xs text-muted">{hint}</span>}
    </Card>
  );
}
