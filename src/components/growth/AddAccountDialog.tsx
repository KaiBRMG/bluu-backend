'use client';

import { useState } from 'react';
import { Button, Description, FieldError, Form, Input, Label, Modal, TextField, toast } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { GROWTH_PLATFORMS, PLATFORM_LABEL, parseProfileUrl, type GrowthPlatform } from '@/lib/growth/platform';
import { findCategory, type CategoryDef, type GrowthCategory } from '@/lib/growth/category';
import type { AddGrowthAccountPayload } from '@/hooks/useGrowthTracking';
import { CategorySelect } from './CategorySelect';
import { CreateCategoryStep } from './CreateCategoryStep';
import { useGrowthCategories } from './categoryContext';

const PLACEHOLDER: Record<GrowthPlatform, string> = {
  facebook: 'https://www.facebook.com/page',
  twitter: 'https://x.com/handle',
};
const PLATFORM_OPTIONS = GROWTH_PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABEL[p] }));

/** Track an account. The server checks it exists, so saving takes a few seconds. */
export function AddAccountDialog({ open, onOpenChange, onAdd }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (payload: AddGrowthAccountPayload) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={(next) => { if (!busy) onOpenChange(next); }}
      isDismissable={!busy}
      isKeyboardDismissDisabled={busy}
    >
      <Modal.Container scroll="inside">
        <Modal.Dialog>
          {/* Mounted per opening, so a cancelled draft never comes back. */}
          {open && <AddAccountSteps onAdd={onAdd} onBusyChange={setBusy} onDone={() => onOpenChange(false)} />}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function AddAccountSteps({ onAdd, onBusyChange, onDone }: {
  onAdd: (payload: AddGrowthAccountPayload) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
  onDone: () => void;
}) {
  const { categories } = useGrowthCategories();
  const [platform, setPlatform] = useState<GrowthPlatform>('twitter');
  const [profileUrl, setProfileUrl] = useState('');
  const [category, setCategory] = useState<GrowthCategory | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set while the "New category" step is showing. */
  const [creating, setCreating] = useState<{ onCreated: (category: CategoryDef) => void } | null>(null);

  if (creating) {
    const back = () => setCreating(null);
    return (
      <CreateCategoryStep
        platform={platform}
        cancelLabel="Back"
        onCancel={back}
        onSavingChange={onBusyChange}
        onCreated={(created) => { creating.onCreated(created); back(); }}
      />
    );
  }

  const typed = profileUrl.trim();
  const parsed = typed ? parseProfileUrl(platform, typed) : null;

  const submit = async () => {
    if (!parsed || saving) return;
    setSaving(true);
    onBusyChange(true);
    setError(null);
    try {
      await onAdd({ platform, profileUrl: typed, category });
      toast.success(`Now tracking @${parsed.handle}`);
      onBusyChange(false);
      onDone();
    } catch (err) {
      // Stays open with the draft: the message usually asks for a correction to it.
      setError(err instanceof Error ? err.message : 'Could not add that account.');
      setSaving(false);
      onBusyChange(false);
    }
  };

  return (
    <Form className="contents" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Modal.Header>
        <Modal.Heading>Add account</Modal.Heading>
        <p className="text-sm text-muted">
          Its follower count is read once a night, at midnight UTC. We check the account exists now,
          which takes a few seconds.
        </p>
      </Modal.Header>

      <Modal.Body className="flex flex-col gap-5 text-foreground">
        <div className="flex flex-col gap-2">
          <Label id="growth-platform">Platform</Label>
          <Segmented
            aria-labelledby="growth-platform"
            fullWidth
            value={platform}
            options={PLATFORM_OPTIONS}
            isDisabled={saving}
            onChange={(next) => {
              setPlatform(next);
              setError(null);
              // Clear a category the new platform cannot hold; the server would refuse it.
              if (category && !findCategory(categories, category)?.platforms.includes(next)) setCategory(null);
            }}
          />
        </div>

        <TextField
          autoFocus
          isRequired
          fullWidth
          variant="secondary"
          value={profileUrl}
          onChange={(v) => { setProfileUrl(v); setError(null); }}
          isDisabled={saving}
          isInvalid={!!error}
          autoComplete="off"
        >
          <Label>Profile link</Label>
          <Input placeholder={PLACEHOLDER[platform]} spellCheck={false} />
          <Description>
            {parsed
              ? `Reads as @${parsed.handle}`
              : typed
                ? `Not a ${PLATFORM_LABEL[platform]} profile link yet.`
                : 'Paste the link to the page itself.'}
          </Description>
          <FieldError>{error}</FieldError>
        </TextField>

        <CategorySelect
          label="Category"
          platform={platform}
          value={category}
          onChange={setCategory}
          isDisabled={saving}
          onRequestCreate={(onCreated) => setCreating({ onCreated })}
        />
      </Modal.Body>

      <Modal.Footer>
        <Button variant="tertiary" onPress={onDone} isDisabled={saving}>Cancel</Button>
        <Button type="submit" isPending={saving} isDisabled={!parsed && !saving}>
          {saving ? 'Checking the account' : 'Start tracking'}
        </Button>
      </Modal.Footer>
    </Form>
  );
}
