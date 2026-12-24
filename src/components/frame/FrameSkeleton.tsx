import { Skeleton } from '@heroui/react';

/** Widths of the sidebar's placeholder rows, so they do not read as a table. */
const ROWS = ['w-24', 'w-32', 'w-28', 'w-36', 'w-24', 'w-32', 'w-40', 'w-28'];

/**
 * The frame before it has loaded: sidebar, header and a neutral page body, on the
 * same lines as `AppFrame`. Always in the page's HTML and hidden unless <html>
 * carries `data-page-load` (lib/pageLoad.ts), so it paints before any bundle.
 */
export default function FrameSkeleton() {
  return (
    <div
      aria-hidden
      className="fixed inset-0 z-[100] hidden overflow-hidden bg-background [html[data-page-load]:not([data-page-load=start])_&]:flex"
    >
      <div className="flex w-64 shrink-0 flex-col border-e border-separator [html[data-page-load=none]_&]:hidden [html[data-page-load=rail]_&]:w-14">
        <div className="flex h-12 items-center px-4">
          <Skeleton className="h-6 w-20 rounded-md" />
        </div>
        <div className="flex flex-col gap-0.5 px-2">
          {ROWS.map((width, i) => (
            <div key={i} className="flex h-9 items-center gap-2.5 overflow-hidden px-2.5">
              <Skeleton className="size-4 shrink-0 rounded-md" />
              <Skeleton className={`h-3.5 shrink-0 rounded-md ${width} [html[data-page-load=rail]_&]:hidden`} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-separator px-6">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-8 w-40 rounded-full" />
        </div>
        <div className="flex flex-col gap-6 p-6">
          <Skeleton className="h-10 w-72 rounded-xl" />
          <Skeleton className="h-28 w-full rounded-3xl" />
          <Skeleton className="h-72 w-full rounded-3xl" />
        </div>
      </div>
    </div>
  );
}
