'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import type { AccountType } from '@/lib/userAccess';
import { getCache, setCache, invalidateCache } from '@/lib/queryCache';

/** One change to a freelancer's access — the body of `POST …/access`. */
export type AccessChange =
  | { action: 'set-end-date'; endDay: string | null; timezone: string; restore?: boolean }
  | { action: 'set-pages'; grant?: string[]; revoke?: string[] }
  | { action: 'convert'; firstName: string; lastName: string; groupId: string };

export type NewUserPayload =
  | { accountType: 'employee'; firstName: string; lastName: string; displayName: string; email: string; groupId: string }
  | { accountType: 'freelancer'; email: string; endDay: string | null; timezone: string; pageIds: string[] };

export interface AdminFullUser {
  uid: string;
  workEmail: string;
  displayName: string;
  photoURL?: string;
  firstName: string;
  lastName: string;
  groups: string[];
  createdAt: string | null;
  /** Null until the registered user actually signs in. */
  lastLoginAt: string | null;
  /**
   * The real "last seen": the last time the app was open in any capacity,
   * stamped by `PresenceReporter`. Absent for anyone who has not been online
   * since presence reporting shipped — which is why the registry falls back to
   * `lastLoginAt` (labelled as a sign-in) rather than showing nothing.
   */
  lastActiveAt?: string | null;
  /**
   * Absent on users created before the onboarding flow shipped — see
   * `isInvitedUser`, which must distinguish `false` from `undefined`.
   */
  hasCompletedOnboarding?: boolean;
  isActive: boolean;
  isArchived?: boolean;
  /** Absent on everyone registered before freelancers existed: an employee. */
  accountType?: AccountType;
  /** ISO. When a freelancer's access ends; null or absent for no end date. */
  accessExpiresAt?: string | null;
  /** The GoLogin address of the seat they hold, if any — the non-secret mirror on `users/{uid}`. */
  gologinEmail?: string;
  role?: 'admin' | 'member';
  jobTitle?: string;
  employmentType?: string;
  gender?: string;
  DOB?: string | null;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  };
  contactInfo?: {
    phoneNumber?: string;
    countryCode?: string;
    personalEmail?: string;
    emergencyContactName?: string;
    emergencyContactNumber?: string;
    emergencyContactEmail?: string;
  };
  paymentMethod?: string;
  paymentInfo?: string;
  userComments?: string;
  enableIdleTimeout?: boolean;
  enableScreenshots?: boolean;
  hasPaidLeave?: boolean;
  timezone?: string;
  timezoneOffset?: string;
  additionalTimezones?: string[];
  permittedPageIds?: string[];
  appVersion?: string | null;
  appPlatform?: string | null;
  /**
   * The bound Telegram account, or absent — written by the bot webhook once
   * the user spends their one-time link, and what actually decides whether
   * alerts reach them.
   */
  telegram?: {
    userId: string;
    chatId: string;
    username?: string | null;
    firstName?: string | null;
    linkedAt: string | null;
  };
}

/**
 * What deactivating, archiving or deleting did to the person's GoLogin seat.
 * Absent on an ordinary profile save. `'failed'` means the Bluu action went
 * through but the seat is still held — it stays listed on GoLogin → Members.
 */
export interface UserLifecycleResult {
  gologinSeat?: 'released' | 'none' | 'failed';
}

export interface AdminGroup {
  id: string;
  name: string;
  description?: string;
  members: string[];
  isDefault: boolean;
  level: number;
}

interface AdminUsersState {
  users: AdminFullUser[];
  groups: AdminGroup[];
  /** Cold load only — the page swaps to skeletons on this and nothing else. */
  loading: boolean;
  /**
   * A refetch behind a mutation. Deliberately separate from `loading`: every
   * mutation here awaits `fetchData(true)`, and while that flag was the same
   * one the page gated its whole tree on, a save unmounted the open drawer,
   * cleared the search and all three filters, and flashed a spinner over the
   * roster. Nothing that follows a write may blank the page.
   */
  refreshing: boolean;
  error: string | null;
}

interface AdminUsersCacheData {
  users: AdminFullUser[];
  groups: AdminGroup[];
}

const CACHE_KEY = 'bluu_admin_users_v1';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
// Invalidated whenever group membership changes so useAdminData (sharing page) re-fetches fresh users
const ADMIN_DATA_CACHE_KEY = 'bluu_admin_pages_v1';

export function useAdminUsers() {
  const { user } = useAuth();
  const authFetch = useAuthFetch();
  const [state, setState] = useState<AdminUsersState>(() => {
    const cached = getCache<AdminUsersCacheData>(CACHE_KEY, CACHE_TTL_MS);
    if (cached) {
      return { users: cached.users, groups: cached.groups, loading: false, refreshing: false, error: null };
    }
    return { users: [], groups: [], loading: true, refreshing: false, error: null };
  });

  const fetchData = useCallback(async (forceRefresh = false) => {
    if (!user) return;

    if (!forceRefresh) {
      const cached = getCache<AdminUsersCacheData>(CACHE_KEY, CACHE_TTL_MS);
      if (cached) {
        setState({ users: cached.users, groups: cached.groups, loading: false, refreshing: false, error: null });
        return;
      }
    }

    try {
      // A refresh over data we already hold re-renders in place; only a cold
      // fetch is allowed to put the page into its loading state.
      setState(prev => ({
        ...prev,
        loading: prev.users.length === 0,
        refreshing: prev.users.length > 0,
        error: null,
      }));
      const idToken = await user.getIdToken();

      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${idToken}` },
      });

      if (!res.ok) {
        if (res.status === 403) throw new Error('Admin access required');
        throw new Error(`Failed to fetch users: ${res.status}`);
      }

      const data = await res.json();
      const users: AdminFullUser[] = data.users || [];
      const groups: AdminGroup[] = data.groups || [];
      setCache<AdminUsersCacheData>(CACHE_KEY, { users, groups });
      setState({ users, groups, loading: false, refreshing: false, error: null });
    } catch (err) {
      console.error('Error fetching admin users:', err);
      setState(prev => ({
        ...prev,
        loading: false,
        refreshing: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      }));
    }
  }, [user]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const updateUser = useCallback(
    async (targetUid: string, updates: Record<string, unknown>): Promise<UserLifecycleResult> => {
      if (!user) throw new Error('Not authenticated');
      const idToken = await user.getIdToken();

      const res = await fetch(`/api/admin/users/${targetUid}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to update user');
      }

      const result = (await res.json().catch(() => ({}))) as UserLifecycleResult;
      invalidateCache(CACHE_KEY);
      await fetchData(true);
      return result;
    },
    [user, fetchData]
  );

  /**
   * Registers a person who has never logged in. This is the only way an
   * account is created — login itself only checks the allowlist these docs form.
   */
  const createUser = useCallback(
    async (payload: NewUserPayload) => {
      if (!user) throw new Error('Not authenticated');
      const idToken = await user.getIdToken();

      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to register user');
      }

      invalidateCache(CACHE_KEY);
      invalidateCache(ADMIN_DATA_CACHE_KEY);
      await fetchData(true);
    },
    [user, fetchData]
  );

  /** End date, pages, or conversion to an employee. Admins only, server-enforced. */
  const changeAccess = useCallback(
    async (targetUid: string, change: AccessChange) => {
      const res: { access?: Partial<AdminFullUser> } = await authFetch(`/api/admin/users/${targetUid}/access`, {
        method: 'POST',
        body: JSON.stringify(change),
      });
      invalidateCache(ADMIN_DATA_CACHE_KEY);

      // A page or an end date changes one person's one field: patch that, in
      // state and in the cache, instead of re-reading every user. Conversion
      // moves group membership too, so it alone takes the full refresh.
      let patch: ((u: AdminFullUser) => AdminFullUser) | null = null;
      if (change.action === 'set-pages') {
        const grant = change.grant ?? [];
        const revoke = change.revoke ?? [];
        patch = (u) => ({
          ...u,
          permittedPageIds: [...new Set([...(u.permittedPageIds ?? []), ...grant])].filter((id) => !revoke.includes(id)),
        });
      } else if (change.action === 'set-end-date' && res.access) {
        const access = res.access;
        patch = (u) => ({ ...u, ...access });
      }
      if (!patch) {
        invalidateCache(CACHE_KEY);
        await fetchData(true);
        return;
      }
      const apply = patch;
      const patchAll = (users: AdminFullUser[]) => users.map((u) => (u.uid === targetUid ? apply(u) : u));
      setState((prev) => ({ ...prev, users: patchAll(prev.users) }));
      const cached = getCache<AdminUsersCacheData>(CACHE_KEY, CACHE_TTL_MS);
      if (cached) setCache<AdminUsersCacheData>(CACHE_KEY, { ...cached, users: patchAll(cached.users) });
    },
    [authFetch, fetchData]
  );

  const resendWelcome = useCallback(
    async (targetUid: string) => {
      await authFetch(`/api/admin/users/${targetUid}/welcome-email`, { method: 'POST' });
    },
    [authFetch]
  );

  const addGroupMembers = useCallback(
    async (groupId: string, uids: string[]) => {
      if (!user) throw new Error('Not authenticated');
      const idToken = await user.getIdToken();

      const res = await fetch(`/api/admin/groups/${groupId}/members`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uids }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to add members');
      }

      invalidateCache(CACHE_KEY);
      invalidateCache(ADMIN_DATA_CACHE_KEY);
      await fetchData(true);
    },
    [user, fetchData]
  );

  const removeGroupMember = useCallback(
    async (groupId: string, uid: string) => {
      if (!user) throw new Error('Not authenticated');
      const idToken = await user.getIdToken();

      const res = await fetch(`/api/admin/groups/${groupId}/members`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uid }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to remove member');
      }

      invalidateCache(CACHE_KEY);
      invalidateCache(ADMIN_DATA_CACHE_KEY);
      await fetchData(true);
    },
    [user, fetchData]
  );

  const deleteUser = useCallback(
    async (targetUid: string): Promise<UserLifecycleResult> => {
      if (!user) throw new Error('Not authenticated');
      const idToken = await user.getIdToken();

      const res = await fetch(`/api/admin/users/${targetUid}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to delete user');
      }

      const result = (await res.json().catch(() => ({}))) as UserLifecycleResult;
      invalidateCache(CACHE_KEY);
      invalidateCache(ADMIN_DATA_CACHE_KEY);
      await fetchData(true);
      return result;
    },
    [user, fetchData]
  );

  return useMemo(() => ({
    ...state,
    refetch: () => fetchData(true),
    createUser,
    updateUser,
    addGroupMembers,
    removeGroupMember,
    deleteUser,
    changeAccess,
    resendWelcome,
  }), [state, fetchData, createUser, updateUser, addGroupMembers, removeGroupMember, deleteUser, changeAccess, resendWelcome]);
}
