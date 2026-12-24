'use client';

import { useMemo } from 'react';
import { Button } from '@heroui/react';
import { Check, Copy, History, Star } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import type { PromptDocument } from '@/types/promptLibrary';
import { useCopyPrompt } from './useCopyPrompt';
import { useRecentCopies } from './useRecentCopies';

/** The rest are one press away, under the Favourites filter. */
const MAX_FAVOURITES = 8;

/**
 * Favourites, then what was copied last, each a single press to copy. Built from
 * the prompts this person can see now, so one they lose access to drops out.
 */
export function QuickCopy() {
  const { user } = useAuth();
  const { prompts, favourites } = usePromptLibrary();
  const { recentIds } = useRecentCopies(user?.uid ?? '');

  const items = useMemo(() => {
    const live = new Map(prompts.filter(p => !p.isArchived).map(p => [p.id, p]));
    const pick = (ids: string[]) => ids.flatMap(id => live.get(id) ?? []);
    const starred = new Set(favourites);
    return [
      ...pick([...favourites].reverse())
        .slice(0, MAX_FAVOURITES)
        .map(prompt => ({ prompt, favourite: true })),
      ...pick(recentIds.filter(id => !starred.has(id))).map(prompt => ({ prompt, favourite: false })),
    ];
  }, [prompts, favourites, recentIds]);

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="quick-copy" className="flex flex-col gap-2">
      <h2 id="quick-copy" className="text-xs font-medium text-muted">
        Quick copy
      </h2>
      <ul className="flex flex-wrap gap-2">
        {items.map(({ prompt, favourite }) => (
          <li key={prompt.id} className="min-w-0 max-w-64">
            <QuickCopyItem prompt={prompt} favourite={favourite} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuickCopyItem({ prompt, favourite }: { prompt: PromptDocument; favourite: boolean }) {
  const [copied, copy] = useCopyPrompt();
  const Origin = favourite ? Star : History;
  return (
    <Button
      variant="tertiary"
      size="sm"
      aria-label={`${copied ? 'Copied' : 'Copy'} ${prompt.title}, ${favourite ? 'favourite' : 'recently copied'}`}
      onPress={() => void copy(prompt)}
      className="max-w-full"
    >
      <Origin className={favourite ? 'size-4 shrink-0 fill-current' : 'size-4 shrink-0 text-muted'} aria-hidden />
      <span className="truncate">{prompt.title}</span>
      {copied ? (
        <Check className="size-4 shrink-0 text-success" aria-hidden />
      ) : (
        <Copy className="size-4 shrink-0 text-muted" aria-hidden />
      )}
    </Button>
  );
}
