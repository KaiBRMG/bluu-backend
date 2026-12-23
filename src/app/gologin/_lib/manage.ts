'use client';

import { useMemo } from 'react';
import { useUserData } from '@/hooks/useUserData';
import {
  GOLOGIN_CAPABILITIES,
  usesMasterGoLoginToken,
  type GoLoginCapability,
  type GoLoginFolderRow,
} from '@/lib/gologin/types';

export type GoLoginCapabilities = Record<GoLoginCapability, boolean> & {
  isAdmin: boolean;
};

/**
 * Which management controls this person gets, from the live `users/{uid}`
 * snapshot — the same source `requireGoLoginCapability` checks on the server,
 * so a grant made on the Sharing page shows up here without a reload (rule 9c:
 * an ID-token claim would not).
 *
 * Client-side convenience only. Every route behind these re-checks (rule 3);
 * hiding a button is not the control.
 */
export function useGoLoginCapabilities(): GoLoginCapabilities {
  const { userData } = useUserData();
  const groups = userData?.groups;
  const permitted = userData?.permittedPageIds;
  return useMemo(() => {
    // Admins run the workspace on the master token, so they hold every
    // capability whatever the Sharing page says — revoking a row must never lock
    // out the only people who can administer the workspace.
    const isAdmin = usesMasterGoLoginToken({ groups });
    const has = (cap: GoLoginCapability) => isAdmin || permitted?.includes(GOLOGIN_CAPABILITIES[cap]) === true;
    return {
      isAdmin,
      members: has('members'),
      profiles: has('profiles'),
      folders: has('folders'),
      sharing: has('sharing'),
    };
  }, [groups, permitted]);
}

/**
 * Who has a profile open right now — derived once, in the page, from the local
 * session map and the live lock snapshot. `self` is a fact, not a display
 * string, so each surface words it for itself.
 */
export interface ProfileHolder {
  self: boolean;
  name: string;
}

/** "You have" / "Kai has" — the subject of every "…this profile open" sentence. */
export function holderHas(holder: ProfileHolder): string {
  return holder.self ? 'You have' : `${holder.name} has`;
}

/** A user-facing folder as the management routes return it. */
export type ManagedFolder = GoLoginFolderRow;

/** Local to this window; the salary and prompt-library `pluralise` helpers live in their own domains. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
