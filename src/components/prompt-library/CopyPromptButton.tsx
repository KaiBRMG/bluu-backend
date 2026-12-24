'use client';

import { Button } from '@heroui/react';
import { Check, Copy } from 'lucide-react';
import type { PromptDocument } from '@/types/promptLibrary';
import { useCopyPrompt } from './useCopyPrompt';

/** Copies the prompt's current text. The page's most-used control, so it is never hidden until hover. */
export function CopyPromptButton({
  prompt,
  returnFocus,
}: {
  prompt: PromptDocument;
  /** For a list driven from a search field: focus goes back there, and the button is not a tab stop. */
  returnFocus?: () => void;
}) {
  const [copied, copy] = useCopyPrompt();
  return (
    <Button
      variant="tertiary"
      size="sm"
      aria-label={`${copied ? 'Copied' : 'Copy'} ${prompt.title}`}
      excludeFromTabOrder={returnFocus !== undefined}
      onPress={() => {
        void copy(prompt);
        returnFocus?.();
      }}
      className="shrink-0"
    >
      {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}
