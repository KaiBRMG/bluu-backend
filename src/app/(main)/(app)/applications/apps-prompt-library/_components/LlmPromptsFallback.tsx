import { Skeleton } from '@heroui/react';

/**
 * What the library shows while the route resolves its params on the server: the
 * filter bar and list skeletons, inside the frame that `(app)/layout.tsx` keeps
 * mounted, so the window never blanks.
 */
export function LlmPromptsFallback() {
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <Skeleton className="h-9 w-full max-w-md rounded-xl" />
      <Skeleton className="h-4 w-32 rounded" />
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map(i => (
          <Skeleton key={i} className="h-11 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
