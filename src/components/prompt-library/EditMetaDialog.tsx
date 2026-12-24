'use client';

import { useState } from 'react';
import { Button, Input, Label, FieldError, Modal, TextField, toast } from '@heroui/react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { type LlmType, type PromptDocument } from '@/types/promptLibrary';
import { CategoryPicker, TagPicker } from './LabelPicker';
import { ImageField } from './ImageField';
import { ModelPicker } from './ModelPicker';
import { focusField } from './focusField';

/**
 * Edits everything ABOUT a prompt — never its text. Text changes go through the
 * versioned editor, so retitling or retagging does not manufacture a version
 * that says nothing changed.
 */
export function EditMetaDialog({
  prompt,
  open,
  onOpenChange,
}: {
  prompt: PromptDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Prompt details</Modal.Heading>
            <p className="text-sm text-muted">Changes here don’t create a version — only edits to the prompt text do.</p>
          </Modal.Header>
          {/* The overlay unmounts its content when closed, so each open seeds fresh. */}
          <EditMetaForm prompt={prompt} onOpenChange={onOpenChange} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function EditMetaForm({
  prompt,
  onOpenChange,
}: {
  prompt: PromptDocument;
  onOpenChange: (open: boolean) => void;
}) {
  const { lib, taxonomy, updateMeta, addLabels } = usePromptLibrary();

  const [llmTypes, setLlmTypes] = useState<LlmType[]>(prompt.llmTypes);
  const [title, setTitle] = useState(prompt.title);
  const [category, setCategory] = useState(prompt.category);
  const [tags, setTags] = useState<string[]>(prompt.tags);
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ image?: string; models?: string; title?: string; category?: string }>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const found: typeof errors = {};
    if (lib.hasModels && llmTypes.length === 0) found.models = 'Pick at least one model.';
    if (!title.trim()) found.title = 'Give the prompt a title.';
    if (!category.trim()) found.category = 'Choose or create a category.';
    setErrors(found);

    const firstInvalid = (['models', 'title', 'category'] as const).find(k => found[k]);
    if (firstInvalid) {
      focusField(`edit-${firstInvalid}`);
      return;
    }

    setSaving(true);
    try {
      await updateMeta(prompt.id, { llmTypes: lib.hasModels ? llmTypes : undefined, title, category, tags }, image ?? undefined);
      toast.success('Prompt updated');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to update the prompt');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      <Modal.Body className="flex flex-col gap-4 p-1">
        {lib.hasImages && (
          <ImageField
            id="edit-image"
            current={prompt.image}
            value={image}
            onChange={next => {
              setImage(next);
              setErrors(prev => ({ ...prev, image: undefined }));
            }}
            error={errors.image}
            onError={message => setErrors(prev => ({ ...prev, image: message }))}
          />
        )}

        {lib.hasModels && (
          <div id="edit-models" className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">
              Models <span className="font-normal text-muted">(pick one or more)</span>
            </p>
            <ModelPicker
              value={llmTypes}
              onChange={next => {
                setLlmTypes(next);
                if (errors.models) setErrors(prev => ({ ...prev, models: undefined }));
              }}
              describedBy={errors.models ? 'edit-models-error' : undefined}
            />
            {errors.models && <p id="edit-models-error" role="alert" className="text-xs text-danger-soft-foreground">{errors.models}</p>}
          </div>
        )}

        <TextField
          id="edit-title"
          fullWidth
          isRequired
          validationBehavior="aria"
          isInvalid={!!errors.title}
          value={title}
          maxLength={160}
          onChange={value => {
            setTitle(value);
            if (errors.title) setErrors(prev => ({ ...prev, title: undefined }));
          }}
        >
          <Label>Title</Label>
          <Input />
          <FieldError>{errors.title}</FieldError>
        </TextField>

        <div id="edit-category">
          <CategoryPicker
            options={taxonomy.categories}
            value={category}
            onChange={next => {
              setCategory(next);
              if (errors.category) setErrors(prev => ({ ...prev, category: undefined }));
            }}
            onCreate={label => addLabels({ categories: [label] })}
            error={errors.category}
          />
        </div>

        <TagPicker
          options={taxonomy.tags}
          value={tags}
          onChange={setTags}
          onCreate={label => addLabels({ tags: [label] })}
        />
      </Modal.Body>
      <Modal.Footer>
        <Button variant="tertiary" onPress={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={saving}>
          {saving ? 'Saving…' : 'Save details'}
        </Button>
      </Modal.Footer>
    </form>
  );
}
