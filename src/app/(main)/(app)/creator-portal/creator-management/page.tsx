'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, SearchX, Users } from 'lucide-react';
import { Button, Skeleton, toast } from '@heroui/react';
import { AddCreatorDialog } from '@/components/admin/creators/AddCreatorDialog';
import { CreatorDrawer } from '@/components/admin/creators/CreatorDrawer';
import type { CreatorAction } from '@/components/admin/creators/CreatorMenu';
import { CreatorsTable } from '@/components/admin/creators/CreatorsTable';
import { CREATOR_STATE_LABEL, creatorState, type CreatorState } from '@/components/admin/creators/creatorUi';
import { FilterBar, type FilterGroup } from '@/components/filters/FilterBar';
import { PageActions } from '@/components/frame/PageTitleContext';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useAdminCreators, writeError, type AdminCreator } from '@/hooks/useAdminCreators';
import { copyText } from '@/lib/copyText';
import { ACCOUNT_PLATFORMS, ACCOUNT_PLATFORM_LABEL } from '@/lib/creators/accountPlatform';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';

/**
 * Creator Management: creators' portal accounts, the other accounts they run,
 * and how each one signs in. An Index (REDESIGN.md §4.4); the filters are in the
 * address.
 */

interface Filters {
  /** '' is everyone who is not archived. */
  status: string;
  platform: string;
  telegram: string;
  q: string;
}
const NO_FILTERS: Filters = { status: '', platform: '', telegram: '', q: '' };
const STATES: CreatorState[] = ['active', 'inactive', 'archived'];
const TELEGRAM = [
  { value: 'missing', label: 'Not connected' },
  { value: 'connected', label: 'Connected' },
  { value: 'ai', label: 'AI creator' },
];

const telegramState = (c: AdminCreator) => (c.isAiCreator ? 'ai' : c.telegram ? 'connected' : 'missing');

function matches(c: AdminCreator, f: Filters): boolean {
  const state = creatorState(c);
  if (f.status ? state !== f.status : state === 'archived') return false;
  // A sub-account counts: filtering by Fansly should find whoever has a Fansly account.
  if (f.platform && c.platform !== f.platform && !c.subAccounts.some(s => s.platform === f.platform)) return false;
  if (f.telegram && telegramState(c) !== f.telegram) return false;
  const q = f.q.trim().toLowerCase().replace(/^@/, '');
  return !q || [c.stageName, c.OFID, c.telegram?.username, ...c.subAccounts.flatMap(s => [s.stageName, s.OFID])]
    .some(text => text?.toLowerCase().includes(q));
}

function readFilters(): Filters {
  const p = readUrlParams();
  return {
    status: p.get('status') ?? '', platform: p.get('platform') ?? '', telegram: p.get('telegram') ?? '', q: p.get('q') ?? '',
  };
}

type Confirming = { action: 'deactivate' | 'reactivate' | 'disconnect' | 'archive' | 'delete'; creator: AdminCreator };

export default function CreatorManagementPage() {
  const api = useAdminCreators();
  const { creators, loading, error } = api;
  const [filters, setFilters] = useState(readFilters);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);

  useEffect(() => {
    writeUrlParams(new URLSearchParams(Object.entries(filters).filter(([, value]) => value)));
  }, [filters]);

  const visible = useMemo(
    () => creators.filter(c => matches(c, filters)).sort((a, b) => a.stageName.localeCompare(b.stageName)),
    [creators, filters],
  );
  const filterGroups = useMemo<FilterGroup[]>(() => {
    // Each value is counted with the other filters applied, so its number is what choosing it shows.
    const group = (key: 'status' | 'platform' | 'telegram', label: string, options: { value: string; label: string }[]): FilterGroup => ({
      key, label, single: true,
      facets: options.map(o => ({ ...o, count: creators.filter(c => matches(c, { ...filters, [key]: o.value })).length })),
      selected: filters[key] ? [filters[key]] : [],
      onChange: ([value = '']) => setFilters(prev => ({ ...prev, [key]: value })),
    });
    return [
      group('status', 'Status', STATES.map(s => ({ value: s, label: CREATOR_STATE_LABEL[s] }))),
      group('platform', 'Platform', ACCOUNT_PLATFORMS.map(p => ({ value: p, label: ACCOUNT_PLATFORM_LABEL[p] }))),
      group('telegram', 'Telegram', TELEGRAM),
    ];
  }, [creators, filters]);

  const hasFilters = Object.values(filters).some(Boolean);
  const clear = () => setFilters(NO_FILTERS);
  const open = creators.find(c => c.uid === openId) ?? null;

  const { restore, mintTelegramLink } = api;
  const handleAction = useCallback((action: CreatorAction, creator: AdminCreator) => {
    if (action === 'open') setOpenId(creator.uid);
    else if (action === 'restore') void restore(creator);
    else if (action === 'link') {
      void mintTelegramLink(creator.uid).then(async url => {
        if (!(await copyText(url))) { toast.danger('Could not copy the link', { description: 'Open the creator to create one you can see.' }); return; }
        toast.success(`Link copied. Send it to ${creator.stageName}`, { description: 'Works once and expires in 7 days.' });
      }).catch(err => toast.danger(writeError(err, 'Could not create a connection link')));
    } else setConfirming({ action, creator });
  }, [restore, mintTelegramLink]);

  const confirm = async (action: Confirming['action']) => {
    if (!confirming) return;
    const { creator } = confirming;
    const done = await ({
      deactivate: () => api.setActive(creator, false),
      reactivate: () => api.setActive(creator, true),
      disconnect: () => api.disconnectTelegram(creator),
      archive: () => api.archive(creator),
      delete: () => api.remove(creator),
    })[action]();
    setConfirming(null);
    if (done && action === 'delete') setOpenId(null);
  };

  return (
    <>
      <PageActions>
        <Button size="sm" className="ml-auto" onPress={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> Add creator
        </Button>
      </PageActions>

      <div className="flex flex-col gap-4">
        <FilterBar
          searchLabel="Search creators by name or handle"
          placeholder="Search creators"
          query={filters.q}
          onQueryChange={q => setFilters(prev => ({ ...prev, q }))}
          filters={filterGroups}
          hasFilters={hasFilters}
          onClearAll={clear}
        />
        {error && <LoadError message={error} onRetry={() => void api.refresh()} />}

        {loading ? (
          <Skeleton className="h-96 w-full rounded-3xl" aria-label="Loading creators" />
        ) : visible.length > 0 ? (
          <>
            <p aria-live="polite" className="text-xs tabular-nums text-muted">
              {visible.length} {visible.length === 1 ? 'creator' : 'creators'}
            </p>
            <CreatorsTable creators={visible} onAction={handleAction} />
          </>
        ) : hasFilters ? (
          <PageEmptyState
            icon={SearchX}
            title="No creators match"
            description="Your search and filters are hiding every creator."
            action={<Button variant="secondary" onPress={clear}>Clear filters</Button>}
          />
        ) : !error && (
          <PageEmptyState
            icon={Users}
            title="No creators yet"
            description="Add one to give them a portal account."
            action={<Button onPress={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add creator</Button>}
          />
        )}
      </div>

      {adding && <AddCreatorDialog api={api} onClose={() => setAdding(false)} />}
      {open && <CreatorDrawer key={open.uid} creator={open} api={api} onAction={handleAction} onClose={() => setOpenId(null)} />}

      <ConfirmDialog
        open={confirming !== null}
        {...confirmCopy(confirming)}
        cancelLabel="Cancel"
        pending={api.busy}
        alternative={confirming?.action === 'delete' && !confirming.creator.isArchived
          ? { label: 'Archive instead', onPress: () => void confirm('archive') }
          : undefined}
        onCancel={() => setConfirming(null)}
        onConfirm={() => { if (confirming) void confirm(confirming.action); }}
      />
    </>
  );
}

function confirmCopy(confirming: Confirming | null) {
  const name = confirming?.creator.stageName ?? '';
  switch (confirming?.action) {
    case 'reactivate': return {
      status: 'accent' as const, confirmVariant: 'primary' as const, confirmLabel: 'Reactivate',
      title: `Reactivate ${name}?`,
      body: 'They will be able to sign in to the creator portal again.',
    };
    case 'deactivate': return {
      status: 'warning' as const, confirmVariant: 'primary' as const, confirmLabel: 'Deactivate',
      title: `Deactivate ${name}?`,
      body: 'They can no longer sign in to the creator portal. Staff still see everything about them, and nothing is deleted.',
    };
    case 'disconnect': return {
      status: 'warning' as const, confirmVariant: 'primary' as const, confirmLabel: 'Disconnect',
      title: `Disconnect ${name} from Telegram?`,
      body: 'They cannot open the portal until they use a new link.',
    };
    case 'archive': return {
      status: 'warning' as const, confirmVariant: 'primary' as const, confirmLabel: 'Archive',
      title: `Archive ${name}?`,
      body: 'They are taken off upcoming shifts and hidden from custom requests, campaigns and content planning, and can no longer sign in. Nothing is deleted, and you can restore them.',
    };
    default: return {
      status: 'danger' as const, confirmVariant: 'danger' as const, confirmLabel: 'Delete',
      title: `Delete ${name}?`,
      body: 'This cannot be undone. Archiving keeps their records and still removes their access.',
    };
  }
}
