'use client';

import { useEffect, useState } from 'react';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { FanLookupHit } from '@/lib/analytics/analyticsTypes';
import { cleanFanName, parseFanLink, type FanPlatform } from '@/lib/fans/fanIdentity';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';

/** What both fan steps share: the picked value, its rules, the wording per platform and the search. */

export interface FanPickValue {
  mode: 'search' | 'existing' | 'new';
  hit: FanLookupHit | null;
  fanName: string;
  profileLink: string;
  /** The platform the pick was made on (`null`: an account on `other`). */
  platform?: FanPlatform | null;
}

export const EMPTY_FAN_PICK: FanPickValue = { mode: 'search', hit: null, fanName: '', profileLink: '' };

/**
 * The platform a pick was made on. Only `undefined` (a pick from before
 * platforms) means OnlyFans — `null` is an account on `other`, and must stay it.
 */
export function pickPlatform(value: FanPickValue): FanPlatform | null {
  return value.platform === undefined ? 'onlyfans' : value.platform;
}

/**
 * Ready to continue: a fan with a name and a link, picked on the account's
 * current platform. Callers that predate accounts pass no platform and get the
 * old rule.
 */
export function isFanPickComplete(value: FanPickValue, platform?: FanPlatform | null): boolean {
  if (platform !== undefined && pickPlatform(value) !== platform) return false;
  // A link to another platform than the account's — the server refuses it, so stop here.
  if (platform) {
    const link = parseFanLink(value.profileLink, platform);
    if (link && link.platform !== platform) return false;
  }
  return value.mode !== 'search' && Boolean(cleanFanName(value.fanName)) && Boolean(value.profileLink.trim());
}

/** What the fan step asks for, per platform. */
export const FAN_COPY: Record<FanPlatform, { search: string; link: string; help: string }> = {
  onlyfans: {
    search: 'Name, OnlyFans id or profile link',
    link: 'onlyfans.com/u123456',
    help: 'Their OnlyFans profile. A link with their id (onlyfans.com/u123456) matches them to their purchases.',
  },
  fansly: {
    search: 'Name, @username or Fansly profile link',
    link: 'fansly.com/username',
    help: 'Their Fansly profile link (fansly.com/username), or @username.',
  },
  justforfans: {
    search: 'Name, @username or JustFor.Fans profile link',
    link: 'justfor.fans/username',
    help: 'Their JustFor.Fans profile link (justfor.fans/username), or @username.',
  },
};

export interface AccountRef {
  creatorId: string;
  accountId: string;
}

export function useFanLookup(rawQ: string, account: AccountRef, platform: FanPlatform, enabled = true) {
  const { creatorId, accountId } = account;
  const authFetch = useAuthFetch();
  const q = useDebouncedValue(rawQ, 200);
  const [hits, setHits] = useState<FanLookupHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const params = new URLSearchParams({ q, platform });
    if (creatorId) params.set('creatorId', creatorId);
    if (accountId && accountId !== creatorId) params.set('accountId', accountId);
    authFetch(`/api/fans/lookup?${params}`)
      .then((res: { hits: FanLookupHit[] }) => {
        if (cancelled) return;
        setHits(res.hits);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not search fans');
      });
    return () => {
      cancelled = true;
    };
  }, [q, creatorId, accountId, platform, enabled, authFetch]);

  return { hits, error };
}

/** An id, or a handle. No platform prefix: every hit is on the chosen account's platform. */
export function fanIdentity(hit: FanLookupHit): string {
  return hit.fanId ?? `@${hit.handle}`;
}

export function hitMeta(hit: FanLookupHit): string {
  return [
    hit.name ? fanIdentity(hit) : 'No name yet',
    hit.spendWithCreator > 0 ? `${formatUsd(hit.spendWithCreator)} with this account` : null,
    hit.customs > 0 ? pluralise(hit.customs, 'custom') : null,
  ].filter(Boolean).join(' · ');
}
