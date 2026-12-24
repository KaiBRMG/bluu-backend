import { Skeleton } from "@heroui/react";

export default function AdminLoading() {
  return (
    <div className="max-w-5xl flex flex-col gap-4">
      <div className="flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-28 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-96 w-full rounded-3xl mt-2" />
    </div>
  );
}
