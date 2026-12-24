"use client";

import { useCallback, useMemo, useState } from "react";
import { Checkbox, toast } from "@heroui/react";
import type { PagePermissionDoc } from "@/types/firestore";
import { GROUP_DISPLAY_NAMES } from "@/types/firestore";
import type { PageDef } from "@/lib/definitions";
import { PageIcon } from "@/components/PageIcon";
import { PersonPicker } from "@/components/people/PersonPicker";
import { UserAvatarStack } from "@/components/people/UserAvatarStack";
import { undoToast } from "@/lib/undoToast";
import { PlainTable } from "@/components/tables/PlainTable";

interface AdminGroup {
  id: string;
  name: string;
  level: number;
}

interface AdminUser {
  uid: string;
  displayName: string;
  workEmail: string;
  photoURL?: string | null;
  groups: string[];
}

type PermissionMap = { groups: Record<string, true>; users: Record<string, true> };

interface PermissionTableProps {
  pages: PageDef[];
  teamspaceName: string;
  pagePermissions: PagePermissionDoc[];
  groups: AdminGroup[];
  users: AdminUser[];
  onUpdatePermission: (pageId: string, permissions: PermissionMap) => Promise<void>;
}

const NAMES = new Intl.ListFormat("en", { type: "conjunction" });

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** A group's human label. Falls back through the fetched name to the raw id. */
function groupLabel(group: AdminGroup): string {
  return GROUP_DISPLAY_NAMES[group.id] || group.name || group.id;
}

export default function PermissionTable({
  pages,
  teamspaceName,
  pagePermissions,
  groups,
  users,
  onUpdatePermission,
}: PermissionTableProps) {
  // Per-page in-flight set: two rows can save concurrently without one
  // clearing the other's disabled state.
  const [savingPages, setSavingPages] = useState<ReadonlySet<string>>(new Set());
  // People just chosen, shown while they are being saved.
  const [pendingUsers, setPendingUsers] = useState<ReadonlyMap<string, string[]>>(new Map());

  // Filter out 'unassigned' group, sort by level. `.filter()` copies, so the
  // sort never touches the prop array.
  const assignableGroups = useMemo(
    () => groups.filter((g) => g.id !== "unassigned").sort((a, b) => a.level - b.level),
    [groups]
  );

  /**
   * Pages in render order, each sub-item directly beneath its parent.
   *
   * A sub-item (`PageDef.parentPageId`) is a capability inside another page
   * rather than a destination — GoLogin's four capabilities are the first. It
   * gets an ordinary row, indented, because it is an ordinary tier-2 grant; the
   * indent is the only thing saying "this is part of the row above", so it must
   * not be sorted away from it by `order`.
   *
   * An orphan — a sub-item whose parent is not in this teamspace — is rendered
   * at top level rather than dropped, so a mis-set `parentPageId` shows up as an
   * odd row instead of a page nobody can grant.
   *
   * Never sorts the prop array in place — it is owned by useAdminData's state.
   */
  const sortedPages = useMemo(() => {
    const byOrder = [...pages].sort((a, b) => a.order - b.order);
    const ids = new Set(byOrder.map((p) => p.pageId));
    const childrenOf = new Map<string, PageDef[]>();
    for (const page of byOrder) {
      if (!page.parentPageId || !ids.has(page.parentPageId)) continue;
      const list = childrenOf.get(page.parentPageId);
      if (list) list.push(page);
      else childrenOf.set(page.parentPageId, [page]);
    }
    return byOrder.flatMap((page) =>
      page.parentPageId && ids.has(page.parentPageId)
        ? []
        : [page, ...(childrenOf.get(page.pageId) ?? [])]
    );
  }, [pages]);

  /**
   * The name a row is announced and toasted under.
   *
   * "Management" on its own is not a permission anyone can reason about — the
   * indent says which page it belongs to visually, and this says it everywhere
   * the indent cannot: aria-labels, and every success/error toast.
   */
  const qualifiedTitle = useCallback(
    (page: PageDef): string => {
      if (!page.parentPageId) return page.title;
      const parent = pages.find((p) => p.pageId === page.parentPageId);
      return parent ? `${parent.title} → ${page.title}` : page.title;
    },
    [pages]
  );

  const usersByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

  const permByPageId = useMemo(() => {
    const map = new Map<string, PagePermissionDoc>();
    for (const doc of pagePermissions) map.set(doc.pageId, doc);
    return map;
  }, [pagePermissions]);

  const currentPermissions = useCallback(
    (pageId: string): PermissionMap => {
      const doc = permByPageId.get(pageId);
      return {
        groups: { ...(doc?.groups || {}) } as Record<string, true>,
        users: { ...(doc?.users || {}) } as Record<string, true>,
      };
    },
    [permByPageId]
  );

  const setSaving = useCallback((pageId: string, saving: boolean) => {
    setSavingPages((prev) => {
      const next = new Set(prev);
      if (saving) next.add(pageId);
      else next.delete(pageId);
      return next;
    });
  }, []);

  /**
   * One write, its outcome always reported. `onDone` says what to say when it
   * worked; a failure leaves access as it was.
   */
  const write = useCallback(
    async (pageId: string, pageTitle: string, next: PermissionMap, onDone: () => void) => {
      setSaving(pageId, true);
      try {
        await onUpdatePermission(pageId, next);
        onDone();
      } catch (err) {
        toast.danger(`Could not update ${pageTitle}`, {
          description: errorMessage(err, "Access is unchanged. Please try again."),
        });
      } finally {
        setSaving(pageId, false);
      }
    },
    [onUpdatePermission, setSaving]
  );

  /**
   * A group toggle. A revocation carries an Undo that re-applies the exact
   * permission map it replaced.
   */
  const applyPermissions = useCallback(
    (opts: {
      pageId: string;
      pageTitle: string;
      next: PermissionMap;
      previous: PermissionMap;
      granted: boolean;
      subject: string;
    }) => {
      const { pageId, pageTitle, next, previous, granted, subject } = opts;
      return write(pageId, pageTitle, next, () => {
        if (granted) {
          toast.success(`${subject} can now access ${pageTitle}`);
          return;
        }
        undoToast(
          `${subject} no longer has access to ${pageTitle}`,
          () => void write(pageId, pageTitle, previous, () => toast.success("Change reverted")),
          { success: true },
        );
      });
    },
    [write]
  );

  const handleGroupToggle = useCallback(
    (page: PageDef, group: AdminGroup, currentlyHasAccess: boolean) => {
      const previous = currentPermissions(page.pageId);
      const next = currentPermissions(page.pageId);
      if (currentlyHasAccess) delete next.groups[group.id];
      else next.groups[group.id] = true;

      void applyPermissions({
        pageId: page.pageId,
        pageTitle: qualifiedTitle(page),
        next,
        previous,
        granted: !currentlyHasAccess,
        subject: groupLabel(group),
      });
    },
    [applyPermissions, currentPermissions, qualifiedTitle]
  );

  /** Everything changed while the picker was open is one write, with one Undo. */
  const handleUsersChange = async (page: PageDef, uids: string[]) => {
    const previous = currentPermissions(page.pageId);
    const next = currentPermissions(page.pageId);
    next.users = Object.fromEntries(uids.map((uid) => [uid, true as const]));

    const nameOf = (uid: string) => usersByUid.get(uid)?.displayName ?? "A deleted account";
    const added = uids.filter((uid) => !previous.users[uid]).map(nameOf);
    const removed = Object.keys(previous.users).filter((uid) => !next.users[uid]).map(nameOf);
    const pageTitle = qualifiedTitle(page);

    setPendingUsers((prev) => new Map(prev).set(page.pageId, uids));
    await write(page.pageId, pageTitle, next, () => {
      if (removed.length === 0) {
        toast.success(`${NAMES.format(added)} can now access ${pageTitle}`);
        return;
      }
      undoToast(
        added.length === 0
          ? `${NAMES.format(removed)} no longer ${removed.length === 1 ? "has" : "have"} access to ${pageTitle}`
          : `Access to ${pageTitle} updated`,
        () => void write(page.pageId, pageTitle, previous, () => toast.success("Change reverted")),
        {
          success: true,
          description: added.length === 0 ? undefined : `Added ${NAMES.format(added)}. Removed ${NAMES.format(removed)}.`,
        },
      );
    });
    setPendingUsers((prev) => {
      const rest = new Map(prev);
      rest.delete(page.pageId);
      return rest;
    });
  };

  const headingId = `teamspace-${teamspaceName}`;

  return (
    <section className="mb-8" aria-labelledby={headingId}>
      <h2 id={headingId} className="mb-3 px-1 text-sm font-medium text-muted">
        {teamspaceName}
      </h2>

      <PlainTable aria-labelledby={headingId}>
            <thead className="table__header">
              <tr>
              <th scope="col" className="table__column w-52">Page</th>
              {assignableGroups.map((g) => (
                <th key={g.id} scope="col" className="table__column text-center">
                  {groupLabel(g)}
                </th>
              ))}
              <th scope="col" className="table__column w-full">Individuals</th>
              </tr>
            </thead>

            <tbody className="table__body">
              {sortedPages.map((page) => {
                const permDoc = permByPageId.get(page.pageId);
                const grantedUids = pendingUsers.get(page.pageId) ?? Object.keys(permDoc?.users || {});
                const grantedPeople = grantedUids.flatMap((uid) => usersByUid.get(uid) ?? []);
                // Not `isDisabled`: the control being used has focus, and
                // disabling it would drop it. A second change is ignored instead.
                const isSaving = savingPages.has(page.pageId);
                const isSubItem = !!page.parentPageId;
                const rowLabel = qualifiedTitle(page);

                return (
                  <tr key={page.pageId} aria-busy={isSaving} className={`table__row ${isSaving ? "opacity-60" : ""}`}>
                    <th scope="row" className="table__cell text-left font-medium">
                      {/* A sub-item is indented behind an L-rule, as in the sidebar. */}
                      <span className={`flex min-w-0 items-center gap-2 ${isSubItem ? "pl-4" : ""}`}>
                        {isSubItem && (
                          <span aria-hidden className="-mr-1 h-3 w-2 shrink-0 rounded-bl border-b border-l border-border" />
                        )}
                        <PageIcon name={page.icon ?? undefined} className="size-4 shrink-0 text-muted" />
                        <span className={`truncate ${isSubItem ? "font-normal" : ""}`} title={page.title}>
                          {page.title}
                        </span>
                      </span>
                    </th>

                    {assignableGroups.map((g) => {
                      const hasAccess = !!permDoc?.groups?.[g.id];
                      return (
                        <td key={g.id} className="table__cell">
                          <div className="flex justify-center">
                            <Checkbox
                              isSelected={hasAccess}
                              isReadOnly={isSaving}
                              onChange={() => handleGroupToggle(page, g, hasAccess)}
                              aria-label={`${groupLabel(g)} access to ${rowLabel}`}
                            >
                              <Checkbox.Content>
                                <Checkbox.Control>
                                  <Checkbox.Indicator />
                                </Checkbox.Control>
                              </Checkbox.Content>
                            </Checkbox>
                          </div>
                        </td>
                      );
                    })}

                    <td className="table__cell">
                      <PersonPicker
                        label={`Individuals with access to ${rowLabel}`}
                        appearance="bare"
                        // Lines the first avatar up with the column heading.
                        className="-ml-0.5 w-fit"
                        selectionMode="multiple"
                        people={users}
                        value={grantedUids}
                        isReadOnly={isSaving}
                        onChange={(uids) => void handleUsersChange(page, uids)}
                        summary={<UserAvatarStack people={grantedPeople} total={grantedUids.length} canAdd />}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
      </PlainTable>
    </section>
  );
}
