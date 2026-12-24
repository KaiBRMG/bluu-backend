'use client';

import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Input, Skeleton, Spinner, TextField, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PlainTable } from '@/components/tables/PlainTable';
import { GroupHeaderRow } from '@/components/smm/shared/GroupHeaderRow';
import { PersonPicker } from '@/components/people/PersonPicker';
import { TokenPicker } from '@/components/pickers/TokenPicker';
import { OptionSelect } from '@/components/filters/OptionSelect';
import { RowMenu } from '@/components/smm/shared/RowMenu';
import { STATUS_OPTIONS, TYPE_OPTIONS, UNASSIGNED, UNASSIGNED_OPTION } from '@/components/smm/shared/accountOptions';
import { TIER_OPTIONS } from '@/components/smm/shared/TierField';
import { NetworkBadge, VIRAL_EMOJI } from '@/components/smm/shared/badges';
import { SMM_NETWORKS, isBonusAccountType } from '@/types/firestore';
import type { SmmAccount, SmmNetwork } from '@/types/firestore';
import type { NetworkGroupState, SmmAccountPayload } from '@/hooks/useSmmAccounts';
import type { SmmUser } from '@/hooks/useSmmUsers';

const COLS = 7;

/** Badge filters sitting beside the search box — mutually exclusive. */
export interface AccountFilters {
  bonus: boolean; // type contains 'Bonus'
  viral: boolean; // isViralBonus
  other: boolean; // type does NOT contain 'Bonus' and isViralBonus is false
}

/** A cell's text field; stages on blur when the value changed. */
function EditableTextCell({ label, value, onSave, className }: {
  label: string;
  value: string;
  onSave: (value: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  // Re-sync the draft when the underlying value changes (render-phase
  // adjustment — the effect-free pattern React recommends).
  const [committed, setCommitted] = useState(value);
  if (committed !== value) {
    setCommitted(value);
    setDraft(value);
  }

  return (
    <TextField fullWidth variant="secondary" aria-label={label} value={draft} onChange={setDraft}>
      <Input
        className={className}
        onBlur={() => {
          const trimmed = draft.trim();
          if (trimmed && trimmed !== value) onSave(trimmed);
          else setDraft(value);
        }}
      />
    </TextField>
  );
}

interface RowHandlers {
  onUpdate: (id: string, updates: Partial<SmmAccountPayload>) => void;
  onEdit: (account: SmmAccount) => void;
  onStatusChange: (account: SmmAccount, status: string) => void;
  onDelete: (account: SmmAccount) => void;
}

/** One account's row — every spec'd column editable inline. */
const AccountRow = memo(function AccountRow({
  account,
  users,
  onUpdate,
  onEdit,
  onStatusChange,
  onDelete,
}: RowHandlers & { account: SmmAccount; users: SmmUser[] }) {
  const name = account.accountName;
  return (
    <tr className="table__row">
      <td className="table__cell min-w-40">
        <div className="flex items-center gap-1">
          {account.isViralBonus && <span aria-hidden className="shrink-0">{VIRAL_EMOJI}</span>}
          <EditableTextCell
            label={`Name of ${name}`}
            value={account.accountName}
            onSave={accountName => onUpdate(account.id, { accountName })}
            className="font-medium"
          />
        </div>
      </td>
      <td className="table__cell min-w-44">
        <EditableTextCell
          label={`Link of ${name}`}
          value={account.accountLink}
          onSave={accountLink => onUpdate(account.id, { accountLink })}
          className="text-muted"
        />
      </td>
      <td className="table__cell min-w-44">
        <TokenPicker
          label={`Types of ${name}`}
          variant="secondary"
          options={TYPE_OPTIONS}
          value={account.type}
          onChange={type => onUpdate(account.id, { type })}
          placeholder="Types"
        />
      </td>
      <td className="table__cell min-w-28">
        {/* Only bonus accounts are tiered — everything else shows nothing at all. */}
        {isBonusAccountType(account.type) ? (
          <OptionSelect
            aria-label={`Tier of ${name}`}
            value={account.tier ? String(account.tier) : ''}
            options={TIER_OPTIONS}
            onChange={tier => onUpdate(account.id, { tier: Number(tier) })}
            placeholder="Set tier"
          />
        ) : (
          <span className="pl-3 text-sm text-muted">—</span>
        )}
      </td>
      <td className="table__cell min-w-40">
        <PersonPicker
          label={`Assignee of ${name}`}
          selectionMode="single"
          variant="secondary"
          isClearable={false}
          value={account.assigned ?? UNASSIGNED}
          extras={UNASSIGNED_OPTION}
          people={users}
          onChange={v => onUpdate(account.id, { assigned: v === UNASSIGNED ? null : v })}
        />
      </td>
      <td className="table__cell min-w-32">
        <OptionSelect
          aria-label={`Status of ${name}`}
          value={account.status}
          options={STATUS_OPTIONS}
          onChange={status => onStatusChange(account, status)}
        />
      </td>
      <td className="table__cell text-right">
        <RowMenu
          label={`Actions for ${name}`}
          actions={[{ id: 'edit', label: 'Edit' }, { id: 'delete', label: 'Delete', danger: true }]}
          onAction={id => (id === 'edit' ? onEdit(account) : onDelete(account))}
        />
      </td>
    </tr>
  );
});

/**
 * A collapsible network section rendered as rows inside the shared table: a
 * clickable group-header row plus, when open, that network's account rows.
 * Collapsed by default and its accounts are not fetched until the group is
 * first expanded (`onExpand`), so the page doesn't read the whole collection
 * up front. An active search force-expands every group to match across networks.
 */
function NetworkGroup({
  network,
  state,
  users,
  search,
  filters,
  pendingEdits,
  onExpand,
  onUpdate,
  onEdit,
  onStatusChange,
  onDelete,
}: {
  network: SmmNetwork;
  state: NetworkGroupState;
  users: SmmUser[];
  search: string;
  filters: AccountFilters;
  pendingEdits: Record<string, Partial<SmmAccountPayload>>;
  onExpand: () => void;
  onUpdate: (id: string, updates: Partial<SmmAccountPayload>) => void;
  onEdit: (account: SmmAccount) => void;
  onStatusChange: (account: SmmAccount, status: string) => void;
  onDelete: (account: SmmAccount) => void;
}) {
  const [manualOpen, setManualOpen] = useState(false);
  // A badge filter narrows the same way a search does: it needs every group's
  // data, and only groups with matches open.
  const searchActive = search.trim().length > 0 || filters.bonus || filters.viral || filters.other;
  // A search needs the group's data to match against, but the group should stay
  // collapsed (showing a spinner) until that data loads. Manual expansion opens
  // immediately regardless of matches.
  const wantData = manualOpen || searchActive;

  // Fetch lazily the first time the group is expanded or a search needs it.
  useEffect(() => {
    if (wantData && !state.loaded && !state.loading && !state.error) onExpand();
  }, [wantData, state.loaded, state.loading, state.error, onExpand]);

  // Overlay any unsaved (staged) edits so the grid reflects them before Save.
  const filtered = useMemo(() => {
    const merged = state.accounts.map((a) => {
      const edit = pendingEdits[a.id];
      return edit ? { ...a, ...edit } as SmmAccount : a;
    });
    const narrowed = merged.filter((a) => (
      (!filters.bonus || isBonusAccountType(a.type)) &&
      (!filters.viral || a.isViralBonus) &&
      (!filters.other || (!isBonusAccountType(a.type) && !a.isViralBonus))
    ));
    const q = search.trim().toLowerCase();
    if (!q) return narrowed;
    return narrowed.filter((a) => [
      a.accountName,
      a.accountLink,
      a.type.join(' '),
      a.tier ? `tier ${a.tier}` : '',
      a.network,
      a.assignedName ?? '',
      a.status,
    ].join(' ').toLowerCase().includes(q));
  }, [state.accounts, search, filters, pendingEdits]);

  // Once a search's results are in, only expand groups that actually matched —
  // a group with zero matches stays collapsed (its "0 of N" count still shows).
  const open = manualOpen || (searchActive && state.loaded && filtered.length > 0);

  return (
    <>
      <GroupHeaderRow open={open} onToggle={() => setManualOpen(o => !o)} colSpan={COLS} isDisabled={searchActive}>
        <NetworkBadge network={network} />
        {state.loading && !state.loaded ? (
          <Spinner size="sm" aria-label={`Loading ${network}`} />
        ) : state.loaded ? (
          <span className="text-xs text-muted">
            {searchActive
              ? `${filtered.length} of ${state.accounts.length}`
              : `${state.accounts.length} account${state.accounts.length === 1 ? '' : 's'}`}
          </span>
        ) : null}
      </GroupHeaderRow>

      {state.error && !state.loading && wantData && (
        <tr className="table__row">
          <td className="table__cell" colSpan={COLS}>
            <LoadError message={`${network}: ${state.error}`} onRetry={onExpand} />
          </td>
        </tr>
      )}

      {open && state.loading && !state.loaded && (
        <tr className="table__row">
          <td className="table__cell" colSpan={COLS}>
            <div className="flex flex-col gap-2">
              {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-8 w-full rounded-lg" />)}
            </div>
          </td>
        </tr>
      )}

      {/* Only reachable via manual expand with no search — a searched group with
          zero matches never opens (see `open` above), so it never needs this. */}
      {open && state.loaded && filtered.length === 0 && (
        <tr className="table__row">
          <td className="table__cell py-6 text-center text-sm text-muted" colSpan={COLS}>
            No accounts in this group.
          </td>
        </tr>
      )}

      {open && filtered.map(account => (
        <AccountRow
          key={account.id}
          account={account}
          users={users}
          onUpdate={onUpdate}
          onEdit={onEdit}
          onStatusChange={onStatusChange}
          onDelete={onDelete}
        />
      ))}
    </>
  );
}

/**
 * Admin account database as one table: shared column headers on top, with each
 * network a collapsible, lazily-loaded group of rows below. Status changes are
 * gated behind a confirm dialog.
 *
 * Memoized: the search input lives in the parent and updates on every keystroke,
 * but this heavy grid only re-renders when its (debounced) props actually change.
 */
export const AccountsDatabaseTable = memo(function AccountsDatabaseTable({
  groupFor,
  loadNetwork,
  users,
  search,
  filters,
  pendingEdits,
  onStage,
  onEdit,
  onDelete,
}: {
  groupFor: (network: string) => NetworkGroupState;
  loadNetwork: (network: string) => void;
  users: SmmUser[];
  search: string;
  filters: AccountFilters;
  pendingEdits: Record<string, Partial<SmmAccountPayload>>;
  onStage: (id: string, updates: Partial<SmmAccountPayload>) => void;
  onEdit: (account: SmmAccount) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [pendingStatus, setPendingStatus] = useState<{ account: SmmAccount; status: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SmmAccount | null>(null);

  // Stable, so a row re-renders only when its account changes.
  const requestStatus = useCallback((account: SmmAccount, status: string) => setPendingStatus({ account, status }), []);

  return (
    <>
      <PlainTable aria-label="Account database">
        <thead className="table__header">
          <tr>
            {['Account', 'Link', 'Type', 'Tier', 'Assigned', 'Status'].map(h => <th key={h} className="table__column">{h}</th>)}
            <th className="table__column w-12"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="table__body">
          {SMM_NETWORKS.map(network => (
            <NetworkGroup
              key={network}
              network={network}
              state={groupFor(network)}
              users={users}
              search={search}
              filters={filters}
              pendingEdits={pendingEdits}
              onExpand={() => loadNetwork(network)}
              // Field edits are staged, not written, until the parent's Save button.
              onUpdate={onStage}
              onEdit={onEdit}
              onStatusChange={requestStatus}
              onDelete={setPendingDelete}
            />
          ))}
        </tbody>
      </PlainTable>

      {/* Status change confirm (spec: alert dialog before toggling status) */}
      <ConfirmDialog
        open={!!pendingStatus}
        status="warning"
        confirmVariant="primary"
        title={`Set ${pendingStatus?.account.accountName} to ${pendingStatus?.status === 'active' ? 'Active' : 'Inactive'}?`}
        body={pendingStatus?.status === 'inactive'
          ? 'Inactive accounts are hidden from every dashboard, calendar and dropdown.'
          : 'The account will become visible on its assignee’s dashboard again.'}
        cancelLabel="Cancel"
        confirmLabel="Continue"
        onCancel={() => setPendingStatus(null)}
        onConfirm={() => {
          if (pendingStatus) onStage(pendingStatus.account.id, { status: pendingStatus.status });
          setPendingStatus(null);
        }}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!pendingDelete}
        title={`Delete ${pendingDelete?.accountName}?`}
        body="This permanently deletes the account and its entire content schedule. Bonus history is kept."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const account = pendingDelete;
          setPendingDelete(null);
          try {
            await onDelete(account.id);
            toast.success('Account deleted');
          } catch (err) {
            toast.danger(err instanceof Error ? err.message : 'Failed to delete account');
          }
        }}
      />
    </>
  );
});
