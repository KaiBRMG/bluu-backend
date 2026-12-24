import { Skeleton } from '@heroui/react';
import { PromptCardsSkeleton } from './PromptCards';

/**
 * What the library shows while the route resolves its params on the server: the
 * filter bar and card skeletons, inside the frame that `(app)/layout.tsx` keeps
 * mounted, so the window never blanks.
 */
export function LlmPromptsFallback() {
  return (
    <div className="flex w-full max-w-7xl flex-col gap-4">
      <Skeleton className="h-9 w-full rounded-xl" />
      <Skeleton className="h-8 w-full max-w-md rounded-3xl" />
      <PromptCardsSkeleton />
    </div>
  );
}
