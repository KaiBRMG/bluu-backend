import { Skeleton } from "@/components/ui/skeleton";

/**
 * Neutral, full-screen, no sidebar: this covers `auth/*` and `onboarding/*`,
 * which have no frame, and the instant before the frame's own layout resolves.
 * (A sidebar skeleton here would be drawn inside the content area of a framed
 * page once the frame is hoisted.)
 */
export default function Loading() {
  return (
    <div className="flex h-screen w-full flex-col items-center justify-center gap-4 p-8">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-64" />
    </div>
  );
}
