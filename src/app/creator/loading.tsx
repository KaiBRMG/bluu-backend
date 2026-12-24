import { Skeleton } from '@heroui/react';
import { SpineSkeleton } from './components/Spine';

/** The segment's loading state, shaped to the screen it precedes: a header bar, the verdict, then rows on the axis. */
export default function CreatorPortalLoading() {
  return (
    <div className="min-h-dvh" aria-busy="true">
      <span className="sr-only" role="status">Loading your portal</span>
      <div className="flex h-14 items-center border-b border-separator px-4" aria-hidden>
        <Skeleton className="h-5 w-24 rounded-lg" />
        <Skeleton className="ml-auto size-8 rounded-full" />
      </div>
      <div className="mx-auto w-full max-w-3xl px-3 pt-8 sm:px-6 sm:pt-12" aria-hidden>
        <Skeleton className="h-3.5 w-32 rounded-lg" />
        <Skeleton className="mt-3 h-7 w-3/5 rounded-lg" />
        <Skeleton className="mb-9 mt-3 h-3.5 w-2/5 rounded-lg" />
        <SpineSkeleton rows={3} />
      </div>
    </div>
  );
}
