'use client';

import { Tag, TagGroup, type Key } from '@heroui/react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { MAX_MODELS_PER_PROMPT, type LlmType } from '@/types/promptLibrary';
import { LlmMark } from './LlmMark';

/**
 * Multi-select over the managed model list: a prompt targets one or more
 * models, so these are toggle chips. At the per-prompt limit the unchosen ones
 * are disabled.
 */
export function ModelPicker({
  value,
  onChange,
  describedBy,
}: {
  value: LlmType[];
  onChange: (next: LlmType[]) => void;
  describedBy?: string;
}) {
  const { models } = usePromptLibrary();
  const full = value.length >= MAX_MODELS_PER_PROMPT;

  const handleChange = (keys: 'all' | Set<Key>) => {
    const next = keys === 'all' ? models.map(m => m.id) : [...keys].map(String);
    onChange(next.slice(0, MAX_MODELS_PER_PROMPT));
  };

  return (
    <TagGroup
      aria-label="Models"
      aria-describedby={describedBy}
      selectionMode="multiple"
      selectedKeys={new Set<Key>(value)}
      onSelectionChange={handleChange}
      disabledKeys={full ? models.filter(m => !value.includes(m.id)).map(m => m.id) : []}
    >
      <TagGroup.List className="flex flex-wrap gap-1.5">
        {models.map(model => (
          <Tag key={model.id} id={model.id} textValue={model.name}>
            <LlmMark llm={model.id} size={14} />
            {model.name}
          </Tag>
        ))}
      </TagGroup.List>
    </TagGroup>
  );
}
