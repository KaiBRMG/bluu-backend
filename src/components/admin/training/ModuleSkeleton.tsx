'use client';

import type { ReactNode } from 'react';
import { Skeleton } from '@heroui/react';

/** Shared by the module page and the route's fallback, so the shapes don't change partway through loading. */
export default function ModuleSkeleton({ header }: { header?: ReactNode }) {
  return (
    <div className="max-w-6xl" aria-hidden>
      {header}
      <Skeleton className="mb-6 h-14 w-72 rounded-xl" />
      <Skeleton className="mb-6 h-72 w-full rounded-3xl" />
      <Skeleton className="h-56 w-full rounded-3xl" />
    </div>
  );
}
