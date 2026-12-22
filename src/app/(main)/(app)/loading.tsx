import { Skeleton } from "@/components/ui/skeleton";

/**
 * Content-only: it renders inside the frame, so it draws no sidebar and no
 * header. Pages with a better-shaped skeleton (admin-portal, time-tracking) have
 * their own `loading.tsx`.
 */
export default function AppLoading() {
  return (
    <div className="flex flex-col gap-4">
      {/* No title bar: the page title is in the frame's header, not the page. */}
      <Skeleton className="h-4 w-64" />
      <div className="mt-4 grid grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-32 w-full rounded-lg" />
        ))}
      </div>
      <Skeleton className="mt-2 h-48 w-full rounded-lg" />
    </div>
  );
}
