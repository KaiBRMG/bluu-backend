'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { Button, Chip, Input, Label, Modal, Tabs, TextArea, TextField, toast } from '@heroui/react';
import { PersonLabel } from '@/components/people/PersonLabel';
import { useUserName } from '@/hooks/useUserName';
import { AccountContentTable } from '@/components/smm/shared/AccountContentTable';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { PersonPicker } from '@/components/people/PersonPicker';
import { TokenPicker } from '@/components/pickers/TokenPicker';
import { STATUS_OPTIONS, TYPE_OPTIONS, UNASSIGNED, UNASSIGNED_OPTION } from '@/components/smm/shared/accountOptions';
import { OptionSelect } from '@/components/filters/OptionSelect';
import { TierField, ViralAccountField, tierError } from '@/components/smm/shared/TierField';
import { AccountStatusBadge, NetworkBadge, TierBadge, TypeBadges, accountDisplayName } from '@/components/smm/shared/badges';
import { arrayEquals, buildDiff } from '@/lib/smm/diff';
import { SMM_NETWORKS } from '@/types/firestore';
import type { SmmAccount, SmmTier } from '@/types/firestore';
import type { SmmAccountPayload } from '@/hooks/useSmmAccounts';
import type { SmmUser } from '@/hooks/useSmmUsers';


const NETWORK_OPTIONS = SMM_NETWORKS.map(n => ({ value: n, label: n }));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1 min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <div className="text-sm break-words">{children}</div>
    </div>
  );
}

/**
 * Large account dialog shared by the dashboard (mode="view": everything
 * read-only except the Content tab) and the admin database (mode="edit":
 * all fields editable except lastUpdatedTime/lastUpdatedBy).
 */
export function AccountDialog({
  account,
  open,
  onOpenChange,
  mode,
  users = [],
  onSave,
  postEditAccounts,
}: {
  account: SmmAccount | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'view' | 'edit';
  users?: SmmUser[]; // SMM group members for the assigned picker (edit mode)
  onSave?: (id: string, updates: Partial<SmmAccountPayload>) => Promise<void>;
  postEditAccounts: SmmAccount[]; // account options for editing posts in the Content tab
}) {
  const { names } = useUserName();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<SmmAccountPayload | null>(null);

  // Seeded when a different account is shown or the dialog reopens.
  const [seeded, setSeeded] = useState<{ account: SmmAccount | null; open: boolean }>({ account: null, open: false });
  if (seeded.account !== account || seeded.open !== open) {
    setSeeded({ account, open });
    if (account && open) setForm({
      accountName: account.accountName,
      accountLink: account.accountLink,
      type: account.type,
      network: account.network,
      tier: account.tier,
      isViralBonus: account.isViralBonus,
      assigned: account.assigned,
      driveLink: account.driveLink,
      comments: account.comments,
      information: account.information,
      status: account.status,
    });
  }

  // Single source of the changed fields — `dirty` and the PATCH body both
  // derive from it, so there's only one field list to keep in sync.
  const updates: Partial<SmmAccountPayload> = !account || !form ? {} : buildDiff(
    form,
    account as unknown as SmmAccountPayload,
    ['accountName', 'accountLink', 'type', 'network', 'tier', 'isViralBonus', 'assigned', 'driveLink', 'comments', 'information', 'status'],
    { type: arrayEquals },
  );
  const dirty = Object.keys(updates).length > 0;

  if (!account) return null;

  // Both fall back to the cached basic-users map: the names are resolved
  // server-side only on the viral/admin scopes, and the dashboard reads
  // `scope=mine`.
  const assignedName = account.assignedName ?? (account.assigned ? names[account.assigned] ?? '' : '');
  const suggestedByName = account.suggestedByName
    ?? (account.suggestedBy ? names[account.suggestedBy] ?? '' : '');
  const editing = mode === 'edit' && form;

  const patch = (updates: Partial<SmmAccountPayload>) =>
    setForm((f) => (f ? { ...f, ...updates } : f));

  const textField = (label: string, key: 'accountName' | 'accountLink' | 'driveLink') => (
    <TextField fullWidth variant="secondary" value={form?.[key] ?? ''} onChange={v => patch({ [key]: v })}>
      <Label>{label}</Label>
      <Input />
    </TextField>
  );

  const handleSave = async () => {
    if (!onSave || !form) return;
    setSaving(true);
    try {
      await onSave(account.id, updates);
      toast.success('Account updated');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to update account');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!saving}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-3xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>{accountDisplayName(account)}</Modal.Heading>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              {editing ? (
                <>
                  {textField('Account name', 'accountName')}
                  {textField('Account link', 'accountLink')}
                  {textField('Drive link', 'driveLink')}
                  <TokenPicker
                    label="Type"
                    showLabel
                    variant="secondary"
                    options={TYPE_OPTIONS}
                    value={form.type}
                    onChange={type => patch({ type })}
                    placeholder="Select types"
                  />
                  <OptionSelect label="Network" value={form.network} options={NETWORK_OPTIONS} onChange={network => patch({ network })} />
                  <TierField
                    type={form.type}
                    tier={(form.tier ?? null) as SmmTier | null}
                    onChange={tier => patch({ tier })}
                  />
                  <PersonPicker
                    label="Assigned"
                    showLabel
                    selectionMode="single"
                    variant="secondary"
                    isClearable={false}
                    value={form.assigned ?? UNASSIGNED}
                    extras={UNASSIGNED_OPTION}
                    people={users}
                    onChange={v => patch({ assigned: v === UNASSIGNED ? null : v })}
                  />
                  <OptionSelect label="Status" value={form.status ?? 'active'} options={STATUS_OPTIONS} onChange={status => patch({ status })} />
                  <ViralAccountField value={!!form.isViralBonus} onChange={isViralBonus => patch({ isViralBonus })} />
                  <TextField fullWidth variant="secondary" value={form.comments ?? ''} onChange={comments => patch({ comments })}>
                    <Label>Comments</Label>
                    <TextArea rows={2} />
                  </TextField>
                </>
              ) : (
                <>
                  <Field label="Account link"><LinkWithCopy url={account.accountLink} /></Field>
                  <Field label="Drive link">
                    {account.driveLink ? <LinkWithCopy url={account.driveLink} /> : <span className="text-muted">—</span>}
                  </Field>
                  <Field label="Type">
                    {account.type.length > 0 ? <TypeBadges type={account.type} /> : <span className="text-muted">—</span>}
                  </Field>
                  <Field label="Network"><NetworkBadge network={account.network} /></Field>
                  {/* Tier is only meaningful on a bonus account — hidden everywhere else. */}
                  {account.tier && <Field label="Tier"><TierBadge tier={account.tier} /></Field>}
                  <Field label="Assigned">
                    {account.assigned
                      ? <PersonLabel name={assignedName} photoURL={account.assignedPhotoURL ?? null} />
                      : <span className="text-sm text-muted">No One</span>}
                  </Field>
                  <Field label="Status"><AccountStatusBadge status={account.status} /></Field>
                  {account.isViralBonus && (
                    <Field label="Viral account"><Chip size="sm"><Chip.Label>Viral posts may be copied</Chip.Label></Chip></Field>
                  )}
                  <Field label="Comments">
                    {account.comments
                      ? <span className="whitespace-pre-wrap">{account.comments}</span>
                      : <span className="text-muted">—</span>}
                  </Field>
                </>
              )}
              {/* Read-only in BOTH modes: `suggestedBy` is stamped when a page
                  suggestion is approved and is deliberately absent from the account
                  PATCH allowlist, so it can't be reassigned by hand. */}
              {account.suggestedBy && (
                <Field label="Suggested by">
                  <PersonLabel name={suggestedByName} photoURL={account.suggestedByPhotoURL ?? null} />
                </Field>
              )}
              <Field label="Last updated">
                <span className="text-muted">
                  {account.lastUpdatedTime ? format(new Date(account.lastUpdatedTime), 'PPp') : '—'}
                  {mode === 'edit' && account.lastUpdatedByName ? ` · by ${account.lastUpdatedByName}` : ''}
                </span>
              </Field>
            </div>

            <Tabs>
              <Tabs.ListContainer className="w-fit">
                <Tabs.List aria-label="Account details">
                  <Tabs.Tab id="information">Information<Tabs.Indicator /></Tabs.Tab>
                  <Tabs.Tab id="content">Content<Tabs.Indicator /></Tabs.Tab>
                </Tabs.List>
              </Tabs.ListContainer>
              <Tabs.Panel id="information" className="pt-3">
                {editing ? (
                  <TextField
                    fullWidth
                    variant="secondary"
                    aria-label="Account information"
                    value={form.information ?? ''}
                    onChange={information => patch({ information })}
                  >
                    <TextArea rows={6} placeholder="Account information, guidelines, notes..." />
                  </TextField>
                ) : account.information ? (
                  <p className="text-sm whitespace-pre-wrap break-words">{account.information}</p>
                ) : (
                  <p className="py-6 text-center text-sm text-muted">No information added yet.</p>
                )}
              </Tabs.Panel>
              {/* Posts are editable even when the rest is read-only. */}
              <Tabs.Panel id="content" className="pt-3">
                <AccountContentTable accountId={account.id} accounts={postEditAccounts} />
              </Tabs.Panel>
            </Tabs>
          </Modal.Body>

          {editing && (
            <Modal.Footer>
              <Button variant="tertiary" onPress={() => onOpenChange(false)} isDisabled={saving}>Cancel</Button>
              <Button
                onPress={handleSave}
                isPending={saving}
                isDisabled={!dirty || !!tierError(form.type, (form.tier ?? null) as SmmTier | null)}
              >
                Save changes
              </Button>
            </Modal.Footer>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
