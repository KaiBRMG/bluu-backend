'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Chip, Input, Label, TextField } from '@heroui/react';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import type { AdminCreator, AdminCreators, AdminSubAccount } from '@/hooks/useAdminCreators';
import type { AccountPlatform } from '@/lib/creators/accountPlatform';
import { PlatformSelect } from './PlatformField';

/**
 * The other accounts a creator runs. For shifts and pay they are peers of the
 * main one: each is assigned on its own and counts as one account (rule 9h).
 *
 * Archive is the ordinary way out. A sub-account's id is on every shift it was
 * assigned to, so the server refuses to delete one that has been used and says
 * why; delete is for one added by mistake.
 */
export function SubAccounts({ creator, api }: {
  creator: AdminCreator;
  api: Pick<AdminCreators, 'busy' | 'saveSubAccount' | 'deleteSubAccount'>;
}) {
  const [label, setLabel] = useState('');
  const [handle, setHandle] = useState('');
  // No default: it is usually a different platform from the main account's.
  const [platform, setPlatform] = useState<AccountPlatform | null>(null);
  const [deleting, setDeleting] = useState<AdminSubAccount | null>(null);
  const rows = [...creator.subAccounts].sort((a, b) => Number(a.isArchived) - Number(b.isArchived));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !platform) return;
    const added = await api.saveSubAccount(creator.uid, null, { label: label.trim(), OFID: handle.trim(), platform }, 'Sub-account added');
    if (added) { setLabel(''); setHandle(''); setPlatform(null); }
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="creator-sub-accounts">
      <div>
        <h3 id="creator-sub-accounts" className="text-sm font-medium">Sub-accounts</h3>
        <p className="text-xs text-muted">
          Each can be assigned to a shift on its own and counts as one account toward that agent’s hourly rate.
        </p>
      </div>

      {rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {rows.map(row => (
            <li key={row.subAccountId} className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-secondary p-2 pl-3">
              <CreatorAvatar creatorId={row.subAccountId} name={row.stageName} photoURL={creator.photoURL} className="size-6 text-[10px]" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm">{row.stageName}</span>
                  {row.isArchived && <Chip size="sm">Archived</Chip>}
                </span>
                {row.OFID && <span className="block truncate text-xs text-muted">{row.OFID}</span>}
              </span>
              {/* Editable here because the platform decides which data the account receives. */}
              <PlatformSelect
                className="w-36" aria-label={`Platform of ${row.stageName}`} value={row.platform} isDisabled={api.busy}
                onChange={next => void api.saveSubAccount(creator.uid, row.subAccountId, { platform: next }, 'Platform updated')}
              />
              <Button
                size="sm" variant="ghost" isDisabled={api.busy}
                onPress={() => void api.saveSubAccount(
                  creator.uid, row.subAccountId, { isArchived: !row.isArchived },
                  `${row.stageName} ${row.isArchived ? 'restored' : 'archived'}`,
                )}
              >
                {row.isArchived ? 'Restore' : 'Archive'}
              </Button>
              <Button isIconOnly size="sm" variant="ghost" isDisabled={api.busy} aria-label={`Delete ${row.stageName}`} onPress={() => setDeleting(row)}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {!creator.isArchived && (
        <form onSubmit={e => void add(e)} className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <TextField fullWidth variant="secondary" value={label} onChange={setLabel} maxLength={40}>
              <Label>Label</Label>
              <Input placeholder="Fansly" autoComplete="off" />
            </TextField>
            <TextField fullWidth variant="secondary" value={handle} onChange={setHandle}>
              <Label>Handle (optional)</Label>
              <Input placeholder="@handle" autoComplete="off" />
            </TextField>
            <PlatformSelect label="Platform" value={platform} onChange={setPlatform} />
          </div>
          <div className="flex items-center justify-between gap-3">
            {/* The name everyone will see, before it is committed to. */}
            <p className="text-xs text-muted" aria-live="polite">
              {label.trim() && <>Will appear as <span className="text-foreground">{creator.stageName} ({label.trim()})</span></>}
            </p>
            <Button type="submit" size="sm" variant="secondary" isDisabled={api.busy || !label.trim() || !platform}>
              <Plus className="size-4" aria-hidden /> Add sub-account
            </Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.stageName}?`}
        body="Only for one added by mistake. An account that has been on a shift cannot be deleted; archive it instead."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        pending={api.busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => { if (deleting) void api.deleteSubAccount(creator.uid, deleting).then(() => setDeleting(null)); }}
      />
    </section>
  );
}
