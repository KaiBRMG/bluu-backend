'use client';

import { useState } from 'react';
import {
  Button, Checkbox, CheckboxGroup, ColorSwatchPicker, Description, FieldError, Form, Input, Label, Modal, TextField, toast,
} from '@heroui/react';
import {
  CATEGORY_NAME_MAX, CATEGORY_TONES, CATEGORY_TONE_KEYS, categoryNameProblem, cleanCategoryName,
  type CategoryDef, type CategoryToneKey,
} from '@/lib/growth/category';
import { GROWTH_PLATFORMS, PLATFORM_LABEL, type GrowthPlatform } from '@/lib/growth/platform';
import { PlatformIcon } from './growthUi';
import { useGrowthCategories } from './categoryContext';

/**
 * Create a category: the contents of a dialog, so it can be that dialog's only
 * step (from a table or the drawer) or a step inside "Add account".
 */
export function CreateCategoryStep({ platform, cancelLabel, onCancel, onCreated, onSavingChange }: {
  /** The platform of the account being filed: the starting scope. */
  platform: GrowthPlatform;
  cancelLabel: string;
  onCancel: () => void;
  onCreated: (category: CategoryDef) => void;
  /** So the dialog can refuse to close mid-save. */
  onSavingChange: (saving: boolean) => void;
}) {
  const { categories, createCategory } = useGrowthCategories();

  const [name, setName] = useState('');
  // The first colour nobody has claimed; grey when the palette is spent.
  const [tone, setTone] = useState<CategoryToneKey>(() => {
    const used = new Set(categories.map((c) => c.tone));
    return CATEGORY_TONE_KEYS.find((t) => t !== 'neutral' && !used.has(t)) ?? 'neutral';
  });
  const [platforms, setPlatforms] = useState<GrowthPlatform[]>([platform]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleaned = cleanCategoryName(name) ?? '';
  // An empty field on open is not an error.
  const problem = cleaned ? categoryNameProblem(cleaned, categories) : null;
  const canSubmit = !!cleaned && !problem && platforms.length > 0 && !saving;
  const owner = categories.find((c) => c.tone === tone)?.name;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    onSavingChange(true);
    setError(null);
    try {
      const category = await createCategory({ name: cleaned, platforms, tone });
      toast.success(`Created ${category.name}`);
      onSavingChange(false);
      onCreated(category);
    } catch (err) {
      // Stays open with the draft: the message is about a field in it.
      setError(err instanceof Error ? err.message : 'Could not create that category.');
      setSaving(false);
      onSavingChange(false);
    }
  };

  return (
    <Form className="contents" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Modal.Header>
        <Modal.Heading>New category</Modal.Heading>
        <p className="text-sm text-muted">
          Groups accounts on the overview and gives them a filter. Anyone with this page can use it.
        </p>
      </Modal.Header>

      <Modal.Body className="flex flex-col gap-5 text-foreground">
        <TextField
          autoFocus
          isRequired
          fullWidth
          variant="secondary"
          value={name}
          onChange={(v) => { setName(v); setError(null); }}
          isInvalid={!!problem || !!error}
          maxLength={CATEGORY_NAME_MAX + 5}
          autoComplete="off"
        >
          <Label>Name</Label>
          <Input placeholder="VIP" spellCheck={false} />
          <Description>Stored in capitals.</Description>
          <FieldError>{problem ?? error}</FieldError>
        </TextField>

        <div className="flex flex-col gap-2">
          <Label id="growth-category-colour">Colour</Label>
          <ColorSwatchPicker
            aria-labelledby="growth-category-colour"
            aria-describedby="growth-category-colour-hint"
            size="sm"
            value={CATEGORY_TONES[tone].color}
            onChange={(next) => {
              const hex = next.toString('hex').toLowerCase();
              const key = CATEGORY_TONE_KEYS.find((k) => CATEGORY_TONES[k].color === hex);
              if (key) setTone(key);
            }}
          >
            {CATEGORY_TONE_KEYS.map((key) => (
              <ColorSwatchPicker.Item key={key} color={CATEGORY_TONES[key].color}>
                <ColorSwatchPicker.Swatch colorName={CATEGORY_TONES[key].label} />
                <ColorSwatchPicker.Indicator />
              </ColorSwatchPicker.Item>
            ))}
          </ColorSwatchPicker>
          <Description id="growth-category-colour-hint">
            {CATEGORY_TONES[tone].label}{owner && `, also used by ${owner}`}
          </Description>
        </div>

        <CheckboxGroup
          value={platforms}
          onChange={(next) => setPlatforms(GROWTH_PLATFORMS.filter((p) => next.includes(p)))}
          isInvalid={platforms.length === 0}
          variant="secondary"
        >
          <Label>For</Label>
          {GROWTH_PLATFORMS.map((p) => (
            <Checkbox key={p} value={p}>
              <Checkbox.Content>
                <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                <PlatformIcon platform={p} />
                {PLATFORM_LABEL[p]}
              </Checkbox.Content>
            </Checkbox>
          ))}
          <FieldError>Choose at least one platform.</FieldError>
        </CheckboxGroup>
      </Modal.Body>

      <Modal.Footer>
        <Button variant="tertiary" onPress={onCancel} isDisabled={saving}>{cancelLabel}</Button>
        <Button type="submit" isPending={saving} isDisabled={!canSubmit && !saving}>Create category</Button>
      </Modal.Footer>
    </Form>
  );
}
