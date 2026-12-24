"use client";

import { useCallback, useMemo, useState } from "react";
import { SearchX, Users } from "lucide-react";
import { Button, Skeleton, Surface, toast } from "@heroui/react";
import { FilterBar, type FilterGroup } from "@/components/filters/FilterBar";
import { PageActions } from "@/components/frame/PageTitleContext";
import { PageEmptyState } from "@/components/states/PageEmptyState";
import { LoadError } from "@/components/states/LoadError";
import { useAdminUsers, type AdminFullUser } from "@/hooks/useAdminUsers";
import { EmployeeIndex, type IndexSection } from "@/components/admin/user-management/EmployeeIndex";
import { GroupSelect } from "@/components/admin/user-management/GroupSelect";
import NewUserDialog from "@/components/admin/user-management/NewUserDialog";
import UserDetailDrawer from "@/components/admin/user-management/UserDetailDrawer";
import { personLabel } from "@/components/admin/user-management/accessFormat";
import { isFreelancer } from "@/lib/userAccess";
import { readUrlParams, writeUrlParams } from "@/lib/urlParams";
import { STAGE_LABEL, USER_STAGES, userStage } from "@/components/admin/user-management/userStatus";

/**
 * User Management — one filtered index of people (the Index pattern,
 * REDESIGN.md §4.4). Filters live in the address, so a view can be linked and
 * survives a reload.
 */

const ACCOUNT_TYPES = [
  { value: "employee", label: "Employee" },
  { value: "freelancer", label: "Freelancer" },
];

const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contractor", "Intern"];

interface Filters {
  /** '' = every stage except archived. Archived is opt-in, never a surprise. */
  stage: string;
  /** '' = everyone; otherwise 'employee' or 'freelancer'. */
  account: string;
  groups: string[];
  employment: string[];
  q: string;
}

const EMPTY_FILTERS: Filters = { stage: "", account: "", groups: [], employment: [], q: "" };

function matches(user: AdminFullUser, f: Filters): boolean {
  const stage = userStage(user);
  if (f.stage) {
    if (stage !== f.stage) return false;
  } else if (stage === "archived") {
    return false;
  }
  if (f.account && isFreelancer(user) !== (f.account === "freelancer")) return false;
  if (f.groups.length && !(user.groups || []).some((g) => f.groups.includes(g))) return false;
  if (f.employment.length && !f.employment.includes(user.employmentType || "")) return false;
  if (f.q) {
    const q = f.q.trim().toLowerCase();
    const hay = [user.firstName, user.lastName, user.displayName, user.workEmail]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    // Email is in the haystack deliberately: it is the one identifier an admin
    // reliably has when someone says "I can't get in", and the old registry
    // search matched names only.
    if (!hay.includes(q)) return false;
  }
  return true;
}

function byName(a: AdminFullUser, b: AdminFullUser): number {
  // Freelancers have no legal name on file; sort them by what the row shows.
  const af = (a.firstName || personLabel(a)).toLowerCase();
  const bf = (b.firstName || personLabel(b)).toLowerCase();
  if (af !== bf) return af.localeCompare(bf);
  return (a.lastName || "").toLowerCase().localeCompare((b.lastName || "").toLowerCase());
}

/* ------------------------------ URL round-trip ----------------------------- */

function readFiltersFromUrl(): Filters {
  const p = readUrlParams();
  const list = (key: string) => (p.get(key) || "").split(",").filter(Boolean);
  return {
    stage: p.get("stage") || "",
    account: p.get("account") || "",
    groups: list("group"),
    employment: list("type"),
    q: p.get("q") || "",
  };
}

function writeFiltersToUrl(f: Filters) {
  const p = new URLSearchParams();
  if (f.stage) p.set("stage", f.stage);
  if (f.account) p.set("account", f.account);
  if (f.groups.length) p.set("group", f.groups.join(","));
  if (f.employment.length) p.set("type", f.employment.join(","));
  if (f.q) p.set("q", f.q);
  writeUrlParams(p);
}

/* --------------------------------- Page ----------------------------------- */

export default function UserManagementPage() {
  const {
    users,
    groups,
    loading,
    refreshing,
    error,
    refetch,
    createUser,
    updateUser,
    addGroupMembers,
    removeGroupMember,
    deleteUser,
    changeAccess,
    resendWelcome,
  } = useAdminUsers();

  const [filters, setFilters] = useState<Filters>(readFiltersFromUrl);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const patch = useCallback((next: Partial<Filters>) => {
    setFilters((prev) => {
      const merged = { ...prev, ...next };
      writeFiltersToUrl(merged);
      return merged;
    });
  }, []);

  const clearAll = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    writeFiltersToUrl(EMPTY_FILTERS);
  }, []);

  const hasFilters =
    !!filters.stage || !!filters.account || filters.groups.length > 0 || filters.employment.length > 0 || !!filters.q;

  /* --------------------------- Filtering + facets -------------------------- */

  const visible = useMemo(
    () => users.filter((u) => matches(u, filters)).sort(byName),
    [users, filters],
  );

  /**
   * Counts are faceted, or they are lies (DESIGN.md §5). Each facet is counted
   * with its own dimension replaced by that one value and every *other* active
   * filter still applied, so the number beside a facet is exactly what clicking
   * it will produce — and a click can never land on an empty list by surprise.
   */
  const stageFacets = useMemo(
    () =>
      USER_STAGES.map((stage) => ({
        value: stage,
        label: STAGE_LABEL[stage],
        count: users.filter((u) => matches(u, { ...filters, stage })).length,
      })),
    [users, filters],
  );

  const accountFacets = useMemo(
    () =>
      // Nothing to filter by until there is a freelancer to find.
      users.some(isFreelancer) || filters.account
        ? ACCOUNT_TYPES.map((t) => ({
            ...t,
            count: users.filter((u) => matches(u, { ...filters, account: t.value })).length,
          }))
        : [],
    [users, filters],
  );

  const groupFacets = useMemo(
    () =>
      groups.map((g) => ({
        value: g.id,
        label: g.name,
        count: users.filter((u) => matches(u, { ...filters, groups: [g.id] })).length,
      })),
    [users, groups, filters],
  );

  const employmentFacets = useMemo(
    () =>
      EMPLOYMENT_TYPES.map((t) => ({
        value: t,
        label: t,
        count: users.filter((u) => matches(u, { ...filters, employment: [t] })).length,
      })),
    [users, filters],
  );

  const sections: IndexSection[] = useMemo(
    () =>
      USER_STAGES.map((stage) => ({
        stage,
        users: visible.filter((u) => userStage(u) === stage),
      })),
    [visible],
  );

  /* -------------------------------- Actions -------------------------------- */

  const handleDeleteUser = useCallback(async () => {
    if (!selectedUserId) return {};
    const result = await deleteUser(selectedUserId);
    setSelectedUserId(null);
    return result;
  }, [selectedUserId, deleteUser]);

  const toggleSelect = useCallback((uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((v) => v !== uid) : [...prev, uid],
    );
  }, []);

  const bulkAddToGroup = useCallback(
    async (groupId: string) => {
      const group = groups.find((g) => g.id === groupId);
      const uids = selectedUids;
      if (!group || uids.length === 0) return;
      setBulkBusy(true);
      try {
        await addGroupMembers(groupId, uids);
        toast.success(
          `${uids.length} ${uids.length === 1 ? "person" : "people"} added to ${group.name}`,
          { description: "They can now reach every page that group grants." },
        );
        setSelectedUids([]);
      } catch (err) {
        toast.danger(`Could not add to ${group.name}`, {
          description: err instanceof Error ? err.message : "Please try again.",
        });
      } finally {
        setBulkBusy(false);
      }
    },
    [groups, selectedUids, addGroupMembers],
  );

  /* --------------------------------- Chrome -------------------------------- */

  const filterGroups: FilterGroup[] = [
    {
      key: "stage", label: "Status", facets: stageFacets, single: true,
      selected: filters.stage ? [filters.stage] : [],
      onChange: (v) => patch({ stage: v[0] ?? "" }),
    },
    {
      key: "account", label: "Account", facets: accountFacets, single: true,
      selected: filters.account ? [filters.account] : [],
      onChange: (v) => patch({ account: v[0] ?? "" }),
    },
    {
      key: "group", label: "Group", facets: groupFacets,
      selected: filters.groups,
      onChange: (groups) => patch({ groups }),
    },
    {
      key: "type", label: "Employment", facets: employmentFacets,
      selected: filters.employment,
      onChange: (employment) => patch({ employment }),
    },
  ];

  const registered = users.filter((u) => !u.isArchived).length;

  return (
    <>
      {createUser && (
        <PageActions>
          <NewUserDialog groups={groups} onCreate={createUser} disabled={loading || !!error} />
        </PageActions>
      )}

      <div className="flex max-w-5xl flex-col gap-6">
        <p className="text-sm text-muted">
          Everyone with an account. People must be registered here before they can sign in.
        </p>

        {error ? (
          <LoadError message={error} onRetry={refetch} />
        ) : (
          <>
            <FilterBar
              searchLabel="Search people by name or email"
              placeholder="Search by name or email"
              query={filters.q}
              onQueryChange={(q) => patch({ q })}
              filters={filterGroups}
              hasFilters={hasFilters}
              onClearAll={clearAll}
            />
            {refreshing && <span aria-live="polite" className="text-xs text-muted">Updating…</span>}

            {loading ? (
              <IndexSkeleton />
            ) : visible.length > 0 ? (
              <EmployeeIndex
                sections={sections}
                groups={groups}
                selectedUids={selectedUids}
                onToggleSelect={toggleSelect}
                onOpen={setSelectedUserId}
                total={visible.length}
              />
            ) : hasFilters ? (
              <PageEmptyState
                icon={SearchX}
                title="Nothing matches these filters"
                description={`Filters are hiding all ${registered} ${registered === 1 ? "person" : "people"}.`}
                action={<Button variant="secondary" onPress={clearAll}>Clear filters</Button>}
              />
            ) : (
              <PageEmptyState
                icon={Users}
                title="Nobody is registered yet"
                description="Add the first person to let them sign in."
              />
            )}
          </>
        )}
      </div>

      {/* Adding a selection to a group, from the list already filtered. */}
      {selectedUids.length > 0 && (
        <div className="fixed inset-x-0 bottom-6 flex justify-center px-4" style={{ zIndex: "var(--z-banner)" }}>
          <Surface className="flex items-center gap-3 rounded-2xl p-2 pl-4 shadow-overlay">
            <span className="text-sm tabular-nums">{selectedUids.length} selected</span>
            <GroupSelect
              label="Add to group"
              selectionMode="single"
              groups={groups}
              placeholder="Add to group"
              className="w-44"
              isDisabled={bulkBusy}
              onChange={(id) => void bulkAddToGroup(id)}
            />
            <Button variant="ghost" size="sm" onPress={() => setSelectedUids([])}>
              Clear
            </Button>
          </Surface>
        </div>
      )}

      <UserDetailDrawer
        userId={selectedUserId}
        users={users}
        groups={groups}
        onClose={() => setSelectedUserId(null)}
        onUpdateUser={updateUser}
        onRefetch={refetch}
        onDeleteUser={handleDeleteUser}
        onChangeAccess={changeAccess}
        onResendWelcome={resendWelcome}
        onAddGroupMembers={addGroupMembers}
        onRemoveGroupMember={removeGroupMember}
      />
    </>
  );
}

function IndexSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-1">
      <span className="sr-only">Loading people</span>
      {Array.from({ length: 8 }).map((_, r) => (
        <div key={r} className="flex items-center gap-3 px-2 py-2">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-40 rounded-md" />
            <Skeleton className="h-2.5 w-64 rounded-md" />
          </div>
          <Skeleton className="hidden h-5 w-16 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}
