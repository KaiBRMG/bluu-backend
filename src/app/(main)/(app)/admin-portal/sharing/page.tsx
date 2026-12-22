"use client";

import { useMemo } from "react";
import { useAdminData } from "@/hooks/useAdminData";
import PermissionTable from "@/components/admin/sharing/PermissionTable";
import EffectivePermissionsPreview from "@/components/admin/sharing/EffectivePermissionsPreview";
import { Button, Skeleton } from "@heroui/react";
import { CircleAlert, FileLock2, Share2 } from "lucide-react";
import { PageEmptyState } from "@/components/states/PageEmptyState";

/** Loading state shaped to the permission tables it replaces. */
function SharingSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-8">
      {[0, 1].map((table) => (
        <div key={table} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-56 w-full rounded-3xl" />
        </div>
      ))}
    </div>
  );
}

export default function SharingPage() {
  const {
    pages,
    teamspaces,
    pagePermissions,
    groups,
    users,
    loading,
    error,
    updatePermission,
    refetch,
  } = useAdminData();

  // Group pages by teamspace
  const pagesByTeamspace = useMemo(() => {
    const map = new Map<string, typeof pages>();
    for (const page of pages) {
      const key = page.teamspaceId;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(page);
    }
    return map;
  }, [pages]);

  // Never sort the hook's state array in place.
  const orderedTeamspaces = useMemo(
    () =>
      [...teamspaces]
        .sort((a, b) => a.order - b.order)
        .filter((ts) => (pagesByTeamspace.get(ts.id)?.length ?? 0) > 0),
    [teamspaces, pagesByTeamspace]
  );

  const header = (
    <p className="mb-6 text-sm text-muted">Manage which groups and users can access each page.</p>
  );

  // Only the first load replaces the page: every write refetches, and swapping
  // the tables for a skeleton then would close the picker and drop focus.
  if (loading && pages.length === 0) {
    return (
      <div className="max-w-6xl">
        {header}
        <SharingSkeleton />
        <span className="sr-only" role="status">
          Loading sharing settings…
        </span>
      </div>
    );
  }

  if (error) {
    // A 403 is an authorization problem, not a transient one — retrying won't help.
    const isForbidden = /admin access required/i.test(error);
    return (
      <div className="max-w-6xl" role="alert">
        <PageEmptyState
          tone="danger"
          icon={isForbidden ? FileLock2 : CircleAlert}
          title={isForbidden ? "You don't have permission to manage sharing" : "Couldn't load sharing settings"}
          description={
            isForbidden ? "This page is restricted to admins. Ask an admin to grant you access." : error
          }
          action={
            isForbidden ? undefined : (
              <Button variant="secondary" onPress={refetch}>
                Try again
              </Button>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl">
      {header}

      {orderedTeamspaces.length === 0 ? (
        <PageEmptyState icon={Share2} title="No pages to manage yet." />
      ) : (
        orderedTeamspaces.map((ts) => (
          <PermissionTable
            key={ts.id}
            teamspaceName={ts.name}
            pages={pagesByTeamspace.get(ts.id)!}
            pagePermissions={pagePermissions}
            groups={groups}
            users={users}
            onUpdatePermission={updatePermission}
          />
        ))
      )}

      <EffectivePermissionsPreview
        pages={pages}
        teamspaces={teamspaces}
        pagePermissions={pagePermissions}
        users={users}
      />
    </div>
  );
}
