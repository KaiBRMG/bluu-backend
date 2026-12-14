'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import {
  FAN_NAME_MAX,
  FAN_NAME_SOURCE_LABEL,
  FAN_PLATFORM_LABEL,
  cleanFanName,
  parseFanLink,
  type FanPlatform,
} from '@/lib/fans/fanIdentity';
import type { FanLookupHit } from '@/lib/analytics/analyticsTypes';

/**
 * The fan step of every "new custom / campaign" wizard. The fan base comes
 * first: search it by name, id, handle or a pasted link, and pick the fan.
 * Only when they are not there does the wizard ask for a profile link.
 *
 * **The fan is on the chosen account's platform** (`CustomAccountField`). An
 * OnlyFans account searches OnlyFans fans and takes OnlyFans links; a Fansly
 * account Fansly fans and links; an account on `other` (`platform: null`) has
 * no fan base, so the step is just a link and a name. A pick made for one
 * platform is dropped when the account moves to another (`isFanPickComplete`
 * refuses it and the search shows again) — the server would refuse it too.
 *
 * **A new custom never leaves a fan nameless.** A fan with a name prefills the
 * name field; a fan without one leaves it empty, and the wizard cannot
 * continue until a name is typed (`isFanPickComplete`) — that name is what the
 * fan base will call them from then on.
 *
 * Controlled: the wizard holds the value (so Back/Next keep the choice) and
 * copies `fanName` / `profileLink` into the request it already sends; the
 * server derives the fan from the link.
 */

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
function pickPlatform(value: FanPickValue): FanPlatform | null {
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
const COPY: Record<FanPlatform, { search: string; link: string; help: string }> = {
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

export function FanPicker({
  creatorId,
  accountId,
  platform = 'onlyfans',
  value,
  onChange,
  inputClass,
}: {
  creatorId: string;
  /** The chosen account (the creator or a sub-account). Defaults to the creator. */
  accountId?: string;
  /** The account's fan platform; `null` for an account on `other`. */
  platform?: FanPlatform | null;
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  inputClass: string;
}) {
  // Stamp every change with the platform it was made on.
  const change = (next: FanPickValue) => onChange({ ...next, platform });
  const account = { creatorId, accountId: accountId || creatorId };
  // A pick from another platform (the account changed underneath it) is not a pick.
  const current = pickPlatform(value) === platform ? value : EMPTY_FAN_PICK;

  if (platform === null) {
    return <OtherPlatformFan value={current} onChange={next => change({ ...next, mode: 'new', hit: null })} inputClass={inputClass} />;
  }
  if (current.mode === 'existing' && current.hit) {
    return <ChosenFan hit={current.hit} value={current} onChange={change} inputClass={inputClass} />;
  }
  if (current.mode === 'new') {
    return <NewFan account={account} platform={platform} value={current} onChange={change} inputClass={inputClass} />;
  }
  return <FanSearch account={account} platform={platform} onChange={change} />;
}

interface AccountRef {
  creatorId: string;
  accountId: string;
}

// ─── Search ──────────────────────────────────────────────────────────

function useFanLookup(rawQ: string, account: AccountRef, platform: FanPlatform, enabled = true) {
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

function FanSearch({ account, platform, onChange }: { account: AccountRef; platform: FanPlatform; onChange: (value: FanPickValue) => void }) {
  const [q, setQ] = useState('');
  const { hits, error } = useFanLookup(q.trim(), account, platform);
  const link = parseFanLink(q, platform);
  const looksLikeLink = Boolean(link);
  // A link to another platform than the account's: say so rather than "not found".
  const wrongPlatform = link && link.platform !== platform ? link.platform : null;
  const creatorId = account.creatorId;

  const choose = (hit: FanLookupHit) =>
    onChange({ mode: 'existing', hit, fanName: hit.name ?? '', profileLink: hit.profileLink });
  const addNew = () =>
    onChange({ mode: 'new', hit: null, fanName: looksLikeLink ? '' : q.trim(), profileLink: looksLikeLink ? q.trim() : '' });

  return (
    <div>
      <span aria-hidden className="mb-1 block text-xs text-zinc-400">Fan</span>
      {/* h-auto: the primitive's h-full would add the "Fan" line's height and spill onto the next field. */}
      <Command
        label="Fan"
        shouldFilter={false}
        className="h-auto rounded-lg border border-zinc-700 bg-zinc-800 focus-within:border-zinc-500"
      >
        <CommandInput
          value={q}
          onValueChange={setQ}
          placeholder={COPY[platform].search}
          autoFocus
        />
        <CommandList className="max-h-60">
          {error ? (
            <p className="px-3 py-2 text-sm text-red-400">{error}</p>
          ) : wrongPlatform ? (
            <p className="px-3 py-2 text-sm text-orange-400">
              That’s a {FAN_PLATFORM_LABEL[wrongPlatform]} link — this account is on {FAN_PLATFORM_LABEL[platform]}.
            </p>
          ) : hits === null ? (
            <p className="px-3 py-2 text-sm text-zinc-400">Searching…</p>
          ) : hits.length === 0 ? (
            <p className="px-3 py-2 text-sm text-zinc-400">
              {q.trim()
                ? looksLikeLink ? 'This fan isn’t in the fan base yet.' : `No fan called “${q.trim()}”.`
                : creatorId ? 'No fans on record for this account yet — search by name or link.' : 'Pick the creator above to see their fans, or search.'}
            </p>
          ) : (
            <CommandGroup heading={q.trim() ? undefined : 'This account’s fans'}>
              {hits.map(hit => (
                <CommandItem key={hit.fanKey} value={hit.fanKey} onSelect={() => choose(hit)} className="flex-col items-start gap-0.5">
                  <span className={cn('truncate', !hit.name && 'font-mono text-xs text-zinc-300')}>
                    {hit.name ?? fanIdentity(hit)}
                  </span>
                  <span className="text-[11px] text-zinc-400">{hitMeta(hit)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup>
            <CommandItem value="__new" onSelect={addNew} disabled={Boolean(wrongPlatform)} className="text-zinc-300">
              <Plus className="size-4" aria-hidden />
              {looksLikeLink ? 'Add a new fan with this link' : 'Add a new fan'}
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </div>
  );
}

/** An id, or a handle. No platform prefix: every hit is on the chosen account's platform. */
function fanIdentity(hit: FanLookupHit): string {
  return hit.fanId ?? `@${hit.handle}`;
}

function hitMeta(hit: FanLookupHit): string {
  return [
    hit.name ? fanIdentity(hit) : 'No name yet',
    hit.spendWithCreator > 0 ? `${formatUsd(hit.spendWithCreator)} with this account` : null,
    hit.customs > 0 ? pluralise(hit.customs, 'custom') : null,
  ].filter(Boolean).join(' · ');
}

// ─── A fan from the fan base ─────────────────────────────────────────

function ChosenFan({
  hit,
  value,
  onChange,
  inputClass,
}: {
  hit: FanLookupHit;
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  inputClass: string;
}) {
  const missing = !cleanFanName(value.fanName);
  return (
    <div className="space-y-3">
      <div>
        <span className="mb-1 block text-xs text-zinc-400">Fan</span>
        <div className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className={cn('truncate text-sm', !hit.name && 'font-mono text-xs text-zinc-300')}>{hit.name ?? fanIdentity(hit)}</p>
            <p className="truncate text-[11px] text-zinc-400">{hitMeta(hit)}</p>
          </div>
          <Button type="button" size="xs" variant="ghost" onClick={() => onChange(EMPTY_FAN_PICK)}>Change</Button>
        </div>
      </div>
      <div>
        <label htmlFor="fan-name" className="mb-1 block text-xs text-zinc-400">Fan name</label>
        <input
          id="fan-name"
          value={value.fanName}
          maxLength={FAN_NAME_MAX}
          onChange={e => onChange({ ...value, fanName: e.target.value })}
          required
          aria-invalid={missing}
          aria-describedby="fan-name-help"
          className={inputClass}
          autoFocus={!hit.name}
        />
        <p id="fan-name-help" className={cn('mt-1 text-[11px]', !hit.name && missing ? 'text-orange-400' : 'text-zinc-400')}>
          {hit.name
            ? `${FAN_NAME_SOURCE_LABEL[hit.nameSource ?? 'customs']} in the fan base. Change it here to use a different name on this custom.`
            : 'This fan has no name yet — the name you enter becomes their name. Required.'}
        </p>
      </div>
    </div>
  );
}

// ─── A fan not in the fan base yet ───────────────────────────────────

function NewFan({
  account,
  platform,
  value,
  onChange,
  inputClass,
}: {
  account: AccountRef;
  platform: FanPlatform;
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  inputClass: string;
}) {
  const link = parseFanLink(value.profileLink, platform);
  const wrongPlatform = link && link.platform !== platform ? link.platform : null;
  const key = link && !wrongPlatform ? link.key : null;
  // A pasted link may belong to a fan who is already in the fan base.
  const { hits } = useFanLookup(value.profileLink.trim(), account, platform, Boolean(key));
  const existing = key ? hits?.find(h => h.fanKey === key || (link?.fanId && h.fanId === link.fanId)) ?? null : null;
  const linkTyped = value.profileLink.trim().length > 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-zinc-400">New fan</span>
        <Button type="button" size="xs" variant="ghost" onClick={() => onChange(EMPTY_FAN_PICK)}>Search the fan base</Button>
      </div>
      <div>
        <label htmlFor="fan-link" className="mb-1 block text-xs text-zinc-400">Profile link</label>
        <input
          id="fan-link"
          value={value.profileLink}
          onChange={e => onChange({ ...value, profileLink: e.target.value })}
          placeholder={COPY[platform].link}
          required
          aria-describedby="fan-link-help"
          aria-invalid={Boolean(wrongPlatform)}
          className={inputClass}
          autoFocus={!value.profileLink}
        />
        {existing ? (
          <p id="fan-link-help" className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-300">
            Already in the fan base{existing.name ? ` as ${existing.name}` : ''}.
            <button
              type="button"
              onClick={() => onChange({ mode: 'existing', hit: existing, fanName: existing.name ?? value.fanName, profileLink: existing.profileLink })}
              className="rounded-sm text-white underline underline-offset-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              Use this fan
            </button>
          </p>
        ) : (
          <p id="fan-link-help" className={cn('mt-1 text-[11px]', linkTyped && !key ? 'text-orange-400' : 'text-zinc-400')}>
            {!linkTyped
              ? COPY[platform].help
              : wrongPlatform
                ? `That’s a ${FAN_PLATFORM_LABEL[wrongPlatform]} link — this account is on ${FAN_PLATFORM_LABEL[platform]}. Paste their ${FAN_PLATFORM_LABEL[platform]} profile, or pick another account.`
                : !key
                  ? `Not a ${FAN_PLATFORM_LABEL[platform]} profile link — this custom won’t join the fan base.`
                  : platform === 'onlyfans' && link?.handle
                    ? 'A handle link works, but can’t be matched to purchases until an admin links the id.'
                    : 'New to the fan base.'}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="fan-name" className="mb-1 block text-xs text-zinc-400">Fan name</label>
        <input
          id="fan-name"
          value={value.fanName}
          maxLength={FAN_NAME_MAX}
          onChange={e => onChange({ ...value, fanName: e.target.value })}
          required
          aria-describedby="new-fan-name-help"
          className={inputClass}
        />
        <p id="new-fan-name-help" className="mt-1 text-[11px] text-zinc-400">What the team calls this fan. Required — it becomes their name in the fan base.</p>
      </div>
    </div>
  );
}

// ─── An account on a platform the fan base does not know ─────────────

/** `other`: no fan identity to search or match, so just the link and the name. */
function OtherPlatformFan({
  value,
  onChange,
  inputClass,
}: {
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  inputClass: string;
}) {
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="fan-link" className="mb-1 block text-xs text-zinc-400">Profile link</label>
        <input
          id="fan-link"
          value={value.profileLink}
          onChange={e => onChange({ ...value, profileLink: e.target.value })}
          required
          aria-describedby="fan-link-help"
          className={inputClass}
        />
        <p id="fan-link-help" className="mt-1 text-[11px] text-zinc-400">
          Their profile on this account’s platform. The fan base doesn’t cover this platform, so this fan won’t join it.
        </p>
      </div>
      <div>
        <label htmlFor="fan-name" className="mb-1 block text-xs text-zinc-400">Fan name</label>
        <input
          id="fan-name"
          value={value.fanName}
          maxLength={FAN_NAME_MAX}
          onChange={e => onChange({ ...value, fanName: e.target.value })}
          required
          className={inputClass}
        />
      </div>
    </div>
  );
}
