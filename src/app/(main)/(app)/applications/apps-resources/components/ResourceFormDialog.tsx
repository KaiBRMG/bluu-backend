'use client';

import { useMemo, useState } from 'react';
import {
  Button, Description, Input, Label, ListBox, Modal, Select, TextField, toast,
} from '@heroui/react';
import { OptionMultiSelect, type MultiOption } from './OptionMultiSelect';
import type { ResourceDocument } from '@/types/resource';
import type { ResourcePayload } from '@/hooks/useResources';

const STATUS_OPTIONS = ['Active', 'Unlisted'];

interface FormState {
  name: string;
  url: string;
  status: string;
  iconEmoji: string;
  groups: string[];
  types: string[];
  users: string[];
}

function toFormState(r?: ResourceDocument): FormState {
  return {
    name: r?.name ?? '',
    url: r?.url ?? '',
    status: r?.status ?? 'Active',
    iconEmoji: r?.icon?.type === 'emoji' ? r.icon.value : '',
    groups: r?.groups ?? [],
    types: r?.types ?? [],
    users: r?.users ?? [],
  };
}

interface ResourceFormProps {
  mode: 'create' | 'edit';
  resource?: ResourceDocument;
  /** Only the groups the caller may write — the API rejects anything else. */
  groupOptions: MultiOption[];
  /**
   * True for a non-admin manager: an untagged resource is admin-only, so saving
   * one without a group would come back 403. Admins may leave it empty.
   */
  groupsRequired?: boolean;
  typeOptions: MultiOption[];
  userOptions: MultiOption[];
  onSubmit: (payload: ResourcePayload) => Promise<void>;
}

/**
 * Create or edit one resource — a short task, so a Modal (REDESIGN.md §4.7).
 * The form state lives in `ResourceForm`, which mounts each time the modal
 * opens, so it always starts from the resource as it is now.
 */
export function ResourceFormDialog({
  open,
  onOpenChange,
  ...formProps
}: ResourceFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <Modal>
      <Modal.Backdrop isOpen={open} onOpenChange={o => { if (!saving) onOpenChange(o); }}>
        <Modal.Container size="md" scroll="inside">
          <Modal.Dialog>
            <ResourceForm
              {...formProps}
              saving={saving}
              setSaving={setSaving}
              onClose={() => onOpenChange(false)}
            />
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function ResourceForm({
  mode,
  resource,
  groupOptions,
  groupsRequired = false,
  typeOptions,
  userOptions,
  onSubmit,
  saving,
  setSaving,
  onClose,
}: ResourceFormProps & {
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onClose: () => void;
}) {
  const initial = useMemo(() => toFormState(resource), [resource]);
  const [form, setForm] = useState<FormState>(initial);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm(prev => ({ ...prev, [key]: value }));

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initial),
    [form, initial]
  );

  const nameValid = form.name.trim().length > 0;
  const groupsValid = !groupsRequired || form.groups.length > 0;
  // Create: enabled once the required fields exist. Edit: only after a change.
  const canSave = nameValid && groupsValid && (mode === 'create' ? true : dirty);

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const url = form.url.trim().length > 0 ? form.url.trim() : null;
      const originalIcon = resource?.icon ?? null;
      const icon: ResourceDocument['icon'] = form.iconEmoji.trim()
        ? { type: 'emoji', value: form.iconEmoji.trim() }
        // Preserve a migrated image icon when the emoji field is left blank.
        : originalIcon?.type === 'url'
          ? originalIcon
          : null;

      await onSubmit({
        name: form.name.trim(),
        url,
        isNotionPage: url === null,
        // Keep the source page URL so page-references still resolve to a link.
        notionPageUrl: resource?.notionPageUrl || url || '',
        groups: form.groups,
        types: form.types,
        status: form.status,
        icon,
        users: form.users,
      });
      toast.success(mode === 'create' ? 'Resource created' : 'Resource updated');
      onClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal.CloseTrigger />
      <Modal.Header>
        <Modal.Heading>{mode === 'create' ? 'New resource' : 'Edit resource'}</Modal.Heading>
        <p className="text-sm text-muted">
          {mode === 'create'
            ? 'Add a new document to the resources collection.'
            : 'Update this resource. Leave the URL blank for a page reference.'}
        </p>
      </Modal.Header>

      <Modal.Body className="flex flex-col gap-4">
        <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3">
          <TextField value={form.iconEmoji} onChange={v => set('iconEmoji', v)}>
            <Label>Icon</Label>
            <Input placeholder="📄" className="text-center" />
          </TextField>
          <TextField
            fullWidth
            isRequired
            value={form.name}
            onChange={v => set('name', v)}
            validationBehavior="aria"
            autoFocus
          >
            <Label>Name</Label>
            <Input />
          </TextField>
        </div>

        <TextField fullWidth type="url" value={form.url} onChange={v => set('url', v)}>
          <Label>URL</Label>
          <Input placeholder="https://…" />
          <Description>Leave blank for a page reference.</Description>
        </TextField>

        <Select
          fullWidth
          value={form.status}
          onChange={v => { if (typeof v === 'string') set('status', v); }}
        >
          <Label>Status</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Description>Unlisted resources are hidden from everyone who cannot manage them.</Description>
          <Select.Popover>
            <ListBox>
              {STATUS_OPTIONS.map(s => (
                <ListBox.Item key={s} id={s} textValue={s}>
                  {s}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>

        <OptionMultiSelect
          label="Groups"
          options={groupOptions}
          value={form.groups}
          onChange={v => set('groups', v)}
          placeholder="Search groups"
          isRequired={groupsRequired}
          description={groupsRequired ? 'You can share with the groups you manage.' : undefined}
        />

        <OptionMultiSelect
          label="Types"
          options={typeOptions}
          value={form.types}
          onChange={v => set('types', v)}
          placeholder="Search types"
        />

        <OptionMultiSelect
          label="Users"
          options={userOptions}
          value={form.users}
          onChange={v => set('users', v)}
          placeholder="Grant access to specific users"
          emptyText="No users found."
        />
      </Modal.Body>

      <Modal.Footer>
        <Button variant="tertiary" onPress={onClose} isDisabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onPress={handleSave} isDisabled={!canSave || saving} isPending={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </Modal.Footer>
    </>
  );
}
