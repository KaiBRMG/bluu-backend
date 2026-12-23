'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { ApiError, useAuthFetch } from '@/hooks/useAuthFetch';
import { useRefreshCreators } from '@/hooks/useCreators';
import type { AccountPlatform } from '@/lib/creators/accountPlatform';

export interface AdminSubAccount {
  subAccountId: string;
  label: string;
  stageName: string;
  OFID: string;
  platform: AccountPlatform | null;
  isArchived: boolean;
}

export interface AdminCreator {
  uid: string;
  stageName: string;
  photoURL: string | null;
  OFID: string;
  platform?: AccountPlatform | null;
  isActive: boolean;
  isArchived: boolean;
  driveLink?: string;
  /** Detected from the creator's device when they sign in; never set by hand. */
  defaultTimezone?: string;
  /**
   * Null until the creator opens their one-time link in Telegram. Telegram is the
   * only way into the portal, so this also answers "can they sign in yet?".
   */
  telegram?: { username: string | null; linkedAt: string | null } | null;
  /**
   * An account with no person behind it, there only so its sales import. Set at
   * creation and never changed; it has no Telegram and cannot sign in.
   */
  isAiCreator?: boolean;
  /** Archived ones included. */
  subAccounts: AdminSubAccount[];
}

export interface CreatorInput {
  stageName: string;
  OFID: string;
  platform: AccountPlatform;
  driveLink: string;
}

/** What an archive did to the schedule; see `creatorArchiveService`. */
interface WriteResponse {
  schedule?: { offersCancelled: number; shiftsUpdated: number; shiftsDeleted: number; seriesSplit: number; shiftsLeftEmpty: number };
  scheduleError?: string;
}

/** Names the shifts left empty, because those need an admin. Silent when nothing was touched. */
function describeScheduleCleanup(s: WriteResponse['schedule']): string | undefined {
  if (!s) return undefined;
  const shifts = s.shiftsUpdated + s.shiftsDeleted + s.seriesSplit;
  const parts: string[] = [];
  if (shifts > 0) parts.push(`Removed from ${shifts} upcoming ${shifts === 1 ? 'shift or roster' : 'shifts and rosters'}`);
  if (s.offersCancelled > 0) parts.push(`${s.offersCancelled} overtime ${s.offersCancelled === 1 ? 'offer' : 'offers'} withdrawn`);
  if (s.shiftsLeftEmpty > 0) parts.push(`${s.shiftsLeftEmpty} ${s.shiftsLeftEmpty === 1 ? 'shift now has' : 'shifts now have'} no account, so re-assign in Shift Management`);
  return parts.length ? `${parts.join('. ')}.` : undefined;
}

/** The server's own message names the rule that failed; anything else is the network. */
export function writeError(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : `${fallback}. Check your connection and try again.`;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Creator Management's roster and every write on it. */
export function useAdminCreators() {
  const { user } = useAuth();
  const authFetch = useAuthFetch();
  const refreshShared = useRefreshCreators();
  const [creators, setCreators] = useState<AdminCreator[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    // Two writes close together must not let the older list land last.
    const mine = ++latest.current;
    try {
      const data = await authFetch('/api/admin/creators') as { creators?: AdminCreator[] };
      if (mine !== latest.current) return;
      setCreators(data.creators ?? []);
      setError(null);
    } catch (err) {
      if (mine === latest.current) setError(writeError(err, 'Could not load creators'));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!user) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request, not in the effect
    void load();
  }, [user, load]);

  /**
   * After a write. Every picker and avatar in the app reads the shared creator
   * store, cached for five minutes, so it is refreshed with this page's list: a
   * new photo would otherwise keep showing the old face, and a deleted account
   * would stay selectable on a shift.
   */
  const refresh = useCallback(async () => {
    refreshShared();
    await load();
  }, [refreshShared, load]);

  /** One write, reported either way. Resolves to whether it worked. */
  const run = useCallback(async (request: () => Promise<unknown>, success: string, failure: string): Promise<boolean> => {
    setBusy(true);
    try {
      const body = await request() as WriteResponse | null;
      // The archive stands even when taking the account off the schedule failed.
      if (body?.scheduleError) toast.warning(success, { description: body.scheduleError });
      else toast.success(success, { description: describeScheduleCleanup(body?.schedule) });
      await refresh();
      return true;
    } catch (err) {
      toast.danger(writeError(err, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const update = useCallback((uid: string, body: Partial<CreatorInput> & { isActive?: boolean; isArchived?: boolean }) =>
    authFetch(`/api/admin/creators/${uid}`, { method: 'PUT', body: JSON.stringify(body) }), [authFetch]);

  const uploadPhoto = useCallback(async (uid: string, file: File) =>
    authFetch(`/api/admin/creators/${uid}/photo`, {
      method: 'POST',
      body: JSON.stringify({ imageData: await toBase64(file), contentType: file.type }),
    }), [authFetch]);

  const create = useCallback(async (input: CreatorInput & { isAiCreator: boolean }): Promise<string> => {
    const { uid } = await authFetch('/api/admin/creators', { method: 'POST', body: JSON.stringify(input) }) as { uid: string };
    return uid;
  }, [authFetch]);

  /**
   * A one-time Telegram connection link. Not idempotent: it voids any earlier
   * link for this creator. It is never stored anywhere readable, so there is no
   * "show it again".
   */
  const mintTelegramLink = useCallback(async (uid: string): Promise<string> => {
    const { url } = await authFetch(`/api/admin/creators/${uid}/telegram-link`, { method: 'POST' }) as { url: string };
    return url;
  }, [authFetch]);

  const setActive = useCallback((c: AdminCreator, isActive: boolean) => run(
    () => update(c.uid, { isActive }),
    `${c.stageName} ${isActive ? 'reactivated' : 'deactivated'}`,
    `Could not ${isActive ? 'reactivate' : 'deactivate'} ${c.stageName}`,
  ), [run, update]);

  const archive = useCallback((c: AdminCreator) => run(
    () => update(c.uid, { isArchived: true, isActive: false }),
    `${c.stageName} archived`,
    `Could not archive ${c.stageName}`,
  ), [run, update]);

  /** Un-archives only. Portal access is `isActive`, so restoring must not quietly give it back. */
  const restore = useCallback((c: AdminCreator) => run(
    () => update(c.uid, { isArchived: false }),
    `${c.stageName} restored`,
    `Could not restore ${c.stageName}`,
  ), [run, update]);

  const remove = useCallback((c: AdminCreator) => run(
    () => authFetch(`/api/admin/creators/${c.uid}`, { method: 'DELETE' }),
    `${c.stageName} deleted`,
    `Could not delete ${c.stageName}`,
  ), [run, authFetch]);

  const disconnectTelegram = useCallback((c: AdminCreator) => run(
    () => authFetch(`/api/admin/creators/${c.uid}/telegram-link`, { method: 'DELETE' }),
    `${c.stageName} disconnected from Telegram`,
    'Could not disconnect Telegram',
  ), [run, authFetch]);

  /** `subId` omitted adds one. */
  const saveSubAccount = useCallback((
    uid: string, subId: string | null, body: Record<string, unknown>, success: string,
  ) => run(
    () => authFetch(`/api/admin/creators/${uid}/subaccounts${subId ? `/${subId}` : ''}`, {
      method: subId ? 'PATCH' : 'POST', body: JSON.stringify(body),
    }),
    success,
    'Could not save the sub-account',
  ), [run, authFetch]);

  const deleteSubAccount = useCallback((uid: string, sub: AdminSubAccount) => run(
    () => authFetch(`/api/admin/creators/${uid}/subaccounts/${sub.subAccountId}`, { method: 'DELETE' }),
    `${sub.stageName} deleted`,
    `Could not delete ${sub.stageName}`,
  ), [run, authFetch]);

  return {
    creators, loading, error, busy, refresh,
    create, update, uploadPhoto, mintTelegramLink,
    setActive, archive, restore, remove, disconnectTelegram, saveSubAccount, deleteSubAccount,
  };
}

export type AdminCreators = ReturnType<typeof useAdminCreators>;
