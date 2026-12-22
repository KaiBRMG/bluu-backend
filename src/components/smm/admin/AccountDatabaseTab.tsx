'use client';

import { useCallback, useEffect, useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { Button, SearchField, ToggleButton, ToggleButtonGroup, toast } from '@heroui/react';
import { AccountsDatabaseTable, type AccountFilters } from '@/components/smm/admin/AccountsDatabaseTable';
import { AddAccountDialog } from '@/components/smm/admin/AddAccountDialog';
import { AccountDialog } from '@/components/smm/shared/AccountDialog';
import { VIRAL_EMOJI } from '@/components/smm/shared/badges';
import { useSmmAccountDatabase, useSmmAccounts, type SmmAccountPayload } from '@/hooks/useSmmAccounts';
import { useSmmUsers } from '@/hooks/useSmmUsers';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { SmmAccount } from '@/types/firestore';

/**
 * Searchable, inline-editable database of every Twitter/X account. Inline field
 * edits are staged locally and only written when the user clicks Save — the
 * parent page guards navigation while edits are unsaved (see {@link saveRef}).
 * Accounts load one network group at a time — see {@link useSmmAccountDatabase}.
 */
export function AccountDatabaseTab({
  onDirtyChange,
  saveRef,
}: {
  onDirtyChange: (dirty: boolean) => void;
  saveRef: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const { groupFor, loadNetwork, createAccount, updateAccount, saveAccounts, deleteAccount } = useSmmAccountDatabase();
  const { users } = useSmmUsers();
  // Slim active-account list for the post-move dropdown in the Content tab.
  const { accounts: activeAccounts } = useSmmAccounts('active');

  const [search, setSearch] = useState('');
  // Filtering + lazy-loading run off the debounced value so keystrokes stay
  // smooth; the input itself stays fully responsive on `search`.
  const debouncedSearch = useDebouncedValue(search, 300);
  const [filters, setFilters] = useState<AccountFilters>({ bonus: false, viral: false, other: false });
  const [addOpen, setAddOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<SmmAccount | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  // Staged (unsaved) inline edits, keyed by account id.
  const [pendingEdits, setPendingEdits] = useState<Record<string, Partial<SmmAccountPayload>>>({});
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(pendingEdits).length > 0;
  // A cell stages on blur. Save is pressable while one is still being typed in,
  // so the press that blurs it is also the press that saves.
  const [typing, setTyping] = useState(false);

  const onStage = useCallback((id: string, updates: Partial<SmmAccountPayload>) => {
    setPendingEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...updates } }));
  }, []);

  const handleSave = useCallback(async () => {
    if (Object.keys(pendingEdits).length === 0) return;
    setSaving(true);
    try {
      await saveAccounts(pendingEdits);
      setPendingEdits({});
      toast.success('Changes saved');
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save changes');
      throw err; // let the navigation guard keep the user on this tab
    } finally {
      setSaving(false);
    }
  }, [pendingEdits, saveAccounts]);

  // Keep the parent's navigation guard in sync with this tab's dirty state + save.
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  // On unmount (e.g. discarding edits by switching tabs), the staged edits are
  // gone — clear the parent's dirty flag so it doesn't stay stale.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  useEffect(() => {
    saveRef.current = handleSave;
    return () => { saveRef.current = null; };
  }, [handleSave, saveRef]);

  // Warn on full-page navigation / reload / close while edits are unsaved.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Stable identity so the memoized table doesn't re-render while typing.
  const handleEdit = useCallback((account: SmmAccount) => {
    setEditAccount(account);
    setEditOpen(true);
  }, []);

  // The quick filters are mutually exclusive: choosing one clears the other.
  const activeFilter = (['bonus', 'viral', 'other'] as const).find(key => filters[key]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField aria-label="Search accounts" className="w-full max-w-sm" value={search} onChange={setSearch}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Search account names, profile links, SMMs..." />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <ToggleButtonGroup
          size="sm"
          aria-label="Quick filters"
          selectionMode="single"
          selectedKeys={activeFilter ? [activeFilter] : []}
          onSelectionChange={keys => {
            const [key] = keys;
            setFilters({ bonus: key === 'bonus', viral: key === 'viral', other: key === 'other' });
          }}
        >
          <ToggleButton id="bonus">Bonus Accounts</ToggleButton>
          <ToggleButton id="viral"><ToggleButtonGroup.Separator />{VIRAL_EMOJI} Viral Bonus Accounts</ToggleButton>
          <ToggleButton id="other"><ToggleButtonGroup.Separator />Other</ToggleButton>
        </ToggleButtonGroup>
        <div className="ml-auto flex items-center gap-2">
          {dirty && <span className="text-xs text-muted">Unsaved changes</span>}
          <Button variant="outline" onPress={() => handleSave().catch(() => {})} isPending={saving} isDisabled={!dirty && !typing}>
            Save
          </Button>
          <Button onPress={() => setAddOpen(true)}>
            <PlusIcon className="size-4" />
            Add Account
          </Button>
        </div>
      </div>

      <div onInput={() => setTyping(true)} onBlur={() => setTyping(false)}>
        <AccountsDatabaseTable
          groupFor={groupFor}
          loadNetwork={loadNetwork}
          users={users}
          search={debouncedSearch}
          filters={filters}
          pendingEdits={pendingEdits}
          onStage={onStage}
          onEdit={handleEdit}
          onDelete={deleteAccount}
        />
      </div>

      <AddAccountDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        users={users}
        onCreate={createAccount}
      />

      <AccountDialog
        account={editAccount}
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        users={users}
        onSave={updateAccount}
        postEditAccounts={activeAccounts}
      />
    </div>
  );
}
