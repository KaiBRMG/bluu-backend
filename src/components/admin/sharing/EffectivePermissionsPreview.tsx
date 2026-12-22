"use client";

import { useMemo, useState } from "react";
import { Card, Chip } from "@heroui/react";
import type { PagePermissionDoc } from "@/types/firestore";
import { GROUP_DISPLAY_NAMES } from "@/types/firestore";
import type { PageDef, TeamspaceDef } from "@/lib/definitions";
import { resolvePagePermission } from "@/lib/services/permissionResolver";
import { PageIcon } from "@/components/PageIcon";
import { PersonPicker } from "@/components/people/PersonPicker";

interface AdminUser {
  uid: string;
  displayName: string;
  workEmail: string;
  groups: string[];
}

interface EffectivePermissionsPreviewProps {
  pages: PageDef[];
  teamspaces: TeamspaceDef[];
  pagePermissions: PagePermissionDoc[];
  users: AdminUser[];
}

export default function EffectivePermissionsPreview({
  pages,
  teamspaces,
  pagePermissions,
  users,
}: EffectivePermissionsPreviewProps) {
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const selectedUser = users.find((u) => u.uid === selectedUid);

  const permMap = useMemo(() => {
    const map = new Map<string, PagePermissionDoc>();
    for (const doc of pagePermissions) {
      map.set(doc.pageId, doc);
    }
    return map;
  }, [pagePermissions]);

  const effectivePermissions = useMemo(() => {
    if (!selectedUser) return [];

    // Never sort the prop array in place — it is shared with PermissionTable.
    return [...pages]
      .sort((a, b) => {
        const tsA = teamspaces.find((t) => t.id === a.teamspaceId)?.order ?? 0;
        const tsB = teamspaces.find((t) => t.id === b.teamspaceId)?.order ?? 0;
        if (tsA !== tsB) return tsA - tsB;
        return a.order - b.order;
      })
      .map((page) => {
        const permDoc = permMap.get(page.pageId);
        const resolved = resolvePagePermission(
          permDoc,
          selectedUser.uid,
          selectedUser.groups || []
        );
        const tsName =
          teamspaces.find((t) => t.id === page.teamspaceId)?.name ||
          page.teamspaceId;

        // A sub-item's own title is a fragment ("Management"); this list has no
        // indent to lean on, so it carries its parent's name.
        const parent = page.parentPageId
          ? pages.find((p) => p.pageId === page.parentPageId)
          : undefined;

        return {
          pageId: page.pageId,
          title: parent ? `${parent.title} → ${page.title}` : page.title,
          icon: page.icon,
          teamspaceName: tsName,
          teamspaceId: page.teamspaceId,
          access: resolved
            ? {
                via: resolved.via,
                groupName:
                  resolved.via === "group" && resolved.groupId
                    ? GROUP_DISPLAY_NAMES[resolved.groupId] || resolved.groupId
                    : undefined,
              }
            : null,
        };
      });
  }, [pages, teamspaces, selectedUser, permMap]);

  // Group results by teamspace
  const groupedByTeamspace = useMemo(() => {
    const map = new Map<string, typeof effectivePermissions>();
    for (const item of effectivePermissions) {
      const key = item.teamspaceId;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return Array.from(map.entries());
  }, [effectivePermissions]);

  const accessibleCount = effectivePermissions.filter((i) => i.access).length;

  return (
    <Card aria-labelledby="effective-access-heading" role="region">
      <Card.Header>
        <h2 id="effective-access-heading" className="text-sm font-medium">
          Effective access
        </h2>
        <p className="text-sm text-muted">
          Check what one person can actually see, and which grant gives it to them.
          Direct grants and group grants combine — either one is enough.
        </p>
      </Card.Header>
      <Card.Content className="gap-4">
        <div className="flex flex-col gap-2">
          <PersonPicker
            label="Person to preview access for"
            className="w-full max-w-xs"
            selectionMode="single"
            people={users}
            value={selectedUid}
            onChange={setSelectedUid}
            summary={
              selectedUser ? (
                `${selectedUser.displayName} (${selectedUser.workEmail})`
              ) : (
                <span className="text-muted">Select a person…</span>
              )
            }
          />
          {selectedUser && (
            <p className="text-xs text-muted">
              Groups:{" "}
              {selectedUser.groups?.map((g) => GROUP_DISPLAY_NAMES[g] || g).join(", ") || "None"} · Can see{" "}
              {accessibleCount} of {effectivePermissions.length} pages
            </p>
          )}
        </div>

        {!selectedUser ? (
          <p className="text-sm text-muted">
            {users.length === 0 ? "No people to preview yet." : "Select a person to see every page they can reach."}
          </p>
        ) : (
          groupedByTeamspace.map(([tsId, items]) => (
            <div key={tsId}>
              <h3 className="mb-1 text-sm font-medium text-muted">{items[0]?.teamspaceName}</h3>
              <ul className="divide-y divide-separator">
                {items.map((item) => (
                  <li key={item.pageId} className="flex items-center justify-between gap-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 text-sm">
                      <PageIcon name={item.icon ?? undefined} className="size-4 shrink-0 text-muted" />
                      <span className="truncate" title={item.title}>
                        {item.title}
                      </span>
                    </span>

                    {item.access ? (
                      <span className="flex shrink-0 items-center gap-2">
                        <Chip size="sm" variant="soft" color="success">Access</Chip>
                        <span className="text-xs text-muted">
                          via {item.access.via === "group" ? item.access.groupName : "Direct"}
                        </span>
                      </span>
                    ) : (
                      <Chip size="sm" variant="soft">No access</Chip>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </Card.Content>
    </Card>
  );
}
