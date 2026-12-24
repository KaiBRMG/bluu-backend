'use client';

import { useCallback } from 'react';
import { toast } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { useCopied } from '@/hooks/useCopied';
import type { PromptDocument } from '@/types/promptLibrary';
import { useRecentCopies } from './useRecentCopies';

/** Copies a prompt's current text and remembers it for Quick copy. Resolves to whether it worked. */
export function useCopyPrompt() {
  const { user } = useAuth();
  const { remember } = useRecentCopies(user?.uid ?? '');
  const [copied, copyText] = useCopied();

  const copy = useCallback(
    async (prompt: Pick<PromptDocument, 'id' | 'text'>) => {
      if (!(await copyText(prompt.text))) {
        toast.danger('Could not copy to the clipboard');
        return false;
      }
      remember(prompt.id);
      return true;
    },
    [copyText, remember],
  );

  return [copied, copy] as const;
}
