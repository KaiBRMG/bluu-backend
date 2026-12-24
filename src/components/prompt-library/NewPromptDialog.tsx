'use client';

import { useState } from 'react';
import { Button, Input, Label, FieldError, Modal, TextField, toast } from '@heroui/react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { hasRichFormatting, htmlToPlainText } from '@/lib/promptHtml';
import { type LlmType } from '@/types/promptLibrary';
import { CategoryPicker, TagPicker } from './LabelPicker';
import { ImageField } from './ImageField';
import { ModelPicker } from './ModelPicker';
import { RichPromptEditor } from '@/components/rich-text/RichPromptEditor';
import { focusField } from './focusField';
import { wordCount } from './format';

export function NewPromptDialog({
  open,
  onOpenChange,
  defaultLlm,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultLlm?: LlmType;
  /** Hands the new prompt's id back so the caller can open it. */
  onCreated?: (id: string) => void;
}) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-2xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>New prompt</Modal.Heading>
            <p className="text-sm text-muted">Saved as version 1. Every later edit is kept as its own version.</p>
          </Modal.Header>
          {/* The overlay unmounts its content when closed, so the next open starts clean. */}
          <NewPromptForm onOpenChange={onOpenChange} defaultLlm={defaultLlm} onCreated={onCreated} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function NewPromptForm({
  onOpenChange,
  defaultLlm,
  onCreated,
}: {
  onOpenChange: (open: boolean) => void;
  defaultLlm?: LlmType;
  onCreated?: (id: string) => void;
}) {
  const { lib, taxonomy, models, createPrompt, addLabels } = usePromptLibrary();

  const [llmTypes, setLlmTypes] = useState<LlmType[]>(
    !lib.hasModels ? [] : defaultLlm ? [defaultLlm] : models[0] ? [models[0].id] : []
  );
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  /**
   * The body in storage form — the same representation the drawer edits,
   * so a prompt can be written with formatting from the first version rather
   * than having to be created plain and then marked up in a second save.
   */
  const [bodyHtml, setBodyHtml] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null);
  const [errors, setErrors] = useState<{
    image?: string;
    models?: string;
    title?: string;
    category?: string;
    text?: string;
  }>({});

  // `text` is derived from the markup, never typed separately — the same rule
  // the server enforces in `resolveBody`, so the two cannot disagree about what
  // the prompt says.
  const text = htmlToPlainText(bodyHtml);

  // The submit button stays enabled and the form answers on submit. A disabled
  // button that never says which field is missing is a dead end — especially
  // once the prompt body has scrolled out of sight.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const found: typeof errors = {};
    if (lib.hasImages && !image) found.image = 'Add an image.';
    if (lib.hasModels && llmTypes.length === 0) found.models = 'Pick at least one model.';
    if (!title.trim()) found.title = 'Give the prompt a title.';
    if (!category.trim()) found.category = 'Choose or create a category.';
    if (!text.trim()) found.text = 'Write the prompt text.';
    setErrors(found);

    const firstInvalid = (['image', 'models', 'title', 'category', 'text'] as const).find(k => found[k]);
    if (firstInvalid) {
      focusField(`prompt-${firstInvalid}`);
      return;
    }

    setSaving(true);
    try {
      const prompt = await createPrompt({
        llmTypes,
        category,
        title,
        tags,
        text,
        // Plain prompts stay plain in Firestore — `textHtml` is only written
        // once a mark has actually been applied.
        textHtml: hasRichFormatting(bodyHtml) ? bodyHtml : null,
      }, image ?? undefined);
      toast.success('Prompt created');
      onOpenChange(false);
      onCreated?.(prompt.id);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to create the prompt');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      <Modal.Body className="flex flex-col gap-4 p-1">
        {lib.hasImages && (
          <ImageField
            id="prompt-image"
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
          <div id="prompt-models" className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">
              Models <span className="font-normal text-muted">(pick one or more)</span>
            </p>
            <ModelPicker
              value={llmTypes}
              onChange={next => {
                setLlmTypes(next);
                if (errors.models) setErrors(prev => ({ ...prev, models: undefined }));
              }}
              describedBy={errors.models ? 'prompt-models-error' : undefined}
            />
            {errors.models && <p id="prompt-models-error" role="alert" className="text-xs text-danger-soft-foreground">{errors.models}</p>}
          </div>
        )}

        <TextField
          id="prompt-title"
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
          <Input placeholder="Cinematic product shot" />
          <FieldError>{errors.title}</FieldError>
        </TextField>

        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div id="prompt-category">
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
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <label htmlFor="prompt-text" className="text-sm font-medium">
              Prompt
            </label>
            <div className="flex items-center gap-3">
              {/* The editor portals its formatting toolbar in here. A state ref:
                  the editor needs a re-render once the node exists. */}
              <div ref={setToolbarHost} className="flex items-center" />
              <span className="text-xs tabular-nums text-muted">{wordCount(text)} words</span>
            </div>
          </div>
          <RichPromptEditor
            id="prompt-text"
            initialHtml=""
            onChange={html => {
              setBodyHtml(html);
              if (errors.text) setErrors(prev => ({ ...prev, text: undefined }));
            }}
            ariaLabel="Prompt text"
            placeholder="Write the prompt exactly as it should be pasted into the model…"
            toolbarHost={toolbarHost}
            invalid={Boolean(errors.text)}
            describedBy={errors.text ? 'prompt-text-error' : undefined}
            bodyClassName="min-h-56"
          />
          {errors.text && <p id="prompt-text-error" role="alert" className="text-xs text-danger-soft-foreground">{errors.text}</p>}
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="tertiary" onPress={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={saving}>
          {saving ? 'Creating…' : 'Create prompt'}
        </Button>
      </Modal.Footer>
    </form>
  );
}
