import { Card, Skeleton } from "@heroui/react";

/** Shaped to the page: the ring and side panel, the tab strip and rows. */
export default function TimeTrackingLoading() {
  return (
    <div className="flex w-full max-w-5xl flex-col gap-6">
      <Card>
        <Card.Content className="flex flex-row items-center gap-10 p-4">
          <Skeleton className="size-[300px] shrink-0 rounded-full" />
          <div className="flex-1 space-y-6">
            <Skeleton className="h-10 w-40 rounded-full" />
            <div className="space-y-3">
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          </div>
        </Card.Content>
      </Card>
      <Skeleton className="h-9 w-80 rounded-full" />
      <div className="space-y-2">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
      </div>
    </div>
  );
}
