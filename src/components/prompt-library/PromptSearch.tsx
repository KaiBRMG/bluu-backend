'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { toast } from '@heroui/react';
import { useUserName } from '@/hooks/useUserName';
import {
  MATCH_FIELD_LABEL,
  PromptSearchIndex,
  parseQuery,
  searchPrompts,
  type PromptSearchHit,
} from '@/lib/promptSearch';
import { type LlmType } from '@/types/promptLibrary';
import { LibraryImage } from './LibraryImage';
import { LlmMarks } from './LlmMark';
import { CopyPromptButton } from './CopyPromptButton';
import { Highlight } from './Highlight';
import { relativeTime } from './format';
import { useCopyPrompt } from './useCopyPrompt';

const MAX_RESULTS = 40;
export const SEARCH_LIST_ID = 'prompt-search-results';

/** Stable per-hit id, so `aria-activedescendant` can point at the active row. */
function optionId(hit: PromptSearchHit): string {
  return `prompt-search-option-${hit.prompt.id}`;
}

/**
 * The library's search. It always searches the WHOLE library — `scope` only
 * changes where a hit from another model is listed, so a search inside one
 * model still surfaces the prompt you were actually thinking of.
 */
export function usePromptSearch(scope: LlmType | null, onOpen: (id: string) => void) {
  const { prompts, modelsById } = usePromptLibrary();
  const { names } = useUserName();
  const [, copyPrompt] = useCopyPrompt();

  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  // The tokenised index survives keystrokes; only scoring re-runs as you type.
  const [index] = useState(() => new PromptSearchIndex());
  const entries = useMemo(
    () =>
      index.sync(
        prompts.filter(p => !p.isArchived),
        uid => names[uid] ?? '',
        id => modelsById[id]?.name ?? id,
      ),
    [index, prompts, names, modelsById],
  );

  const terms = useMemo(() => parseQuery(query), [query]);
  const hits = useMemo(
    () => (terms.length ? searchPrompts(entries, query, MAX_RESULTS) : []),
    [entries, query, terms.length],
  );

  // A hit under the chosen model comes first; the rest are still shown, flagged.
  const ordered = useMemo(() => {
    if (!scope) return hits;
    const rank = (h: PromptSearchHit) => (h.prompt.llmTypes.includes(scope) ? 0 : 1);
    return [...hits].sort((a, b) => rank(a) - rank(b) || b.score - a.score);
  }, [hits, scope]);

  // Clamped rather than reset from an effect: the list can shrink under the cursor.
  const activeIndex = ordered.length ? Math.min(active, ordered.length - 1) : 0;
  const searching = terms.length > 0;
  const expanded = searching && ordered.length > 0;

  const change = (next: string) => {
    setQuery(next);
    setActive(0);
  };

  // Escape is the SearchField's own: it clears.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!expanded) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((activeIndex + 1) % ordered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((activeIndex - 1 + ordered.length) % ordered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const { prompt } = ordered[activeIndex];
      if (e.metaKey || e.ctrlKey) {
        void copyPrompt(prompt).then(ok => ok && toast.success(`Copied “${prompt.title}”`));
      } else {
        onOpen(prompt.id);
      }
    }
  };

  return {
    query,
    change,
    terms,
    ordered,
    searching,
    activeIndex,
    setActive,
    open: onOpen,
    scope,
    inputProps: {
      role: 'combobox',
      'aria-expanded': expanded,
      'aria-controls': SEARCH_LIST_ID,
      'aria-activedescendant': expanded ? optionId(ordered[activeIndex]) : undefined,
      'aria-autocomplete': 'list',
      'aria-describedby': 'prompt-search-hint',
      onKeyDown,
    } as const,
  };
}

export function SearchResults({
  search,
  focusSearch,
}: {
  search: ReturnType<typeof usePromptSearch>;
  focusSearch: () => void;
}) {
  const { lib } = usePromptLibrary();
  const { ordered, terms, activeIndex, setActive, open, scope } = search;
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const firstElsewhere = scope ? ordered.findIndex(h => !h.prompt.llmTypes.includes(scope)) : -1;

  return (
    <div className="flex flex-col gap-2">
      <p className="px-3 text-xs text-muted" aria-hidden>
        <span className="tabular-nums">{ordered.length}</span>
        {ordered.length === 1 ? ' prompt matches' : ' prompts match'}
        {ordered.length === MAX_RESULTS ? ' (showing the strongest matches)' : ''}
        {ordered.length > 0 ? ' · Enter to open, Ctrl/⌘ + Enter to copy' : ''}
      </p>

      {ordered.length === 0 ? (
        <p className="px-3 py-6 text-sm text-muted">No prompt matches every word. Try fewer words.</p>
      ) : (
        <ul ref={listRef} id={SEARCH_LIST_ID} role="listbox" aria-label="Search results" className="flex flex-col">
          {ordered.map((hit, i) => (
            // The <li> is only layout, so the listbox still owns its options. Copy
            // sits beside the option, never inside it, and is for the pointer: the
            // keyboard stays in the search field and copies with Ctrl/⌘ + Enter.
            <li key={hit.prompt.id} role="none" onMouseEnter={() => setActive(i)}>
              {i === firstElsewhere && (
                <p className="mx-3 mb-2 mt-4 border-b border-separator pb-1 text-xs font-semibold text-muted">
                  In other models
                </p>
              )}
              <div
                data-active={i === activeIndex}
                className="flex items-center gap-3 rounded-xl pe-3 data-[active=true]:bg-surface"
              >
                <div
                  id={optionId(hit)}
                  role="option"
                  aria-selected={i === activeIndex}
                  onClick={() => open(hit.prompt.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-2.5 ps-3"
                >
                  {lib.hasImages && (
                    <LibraryImage src={hit.prompt.image?.thumbUrl} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg" />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-sm font-medium">
                        <Highlight text={hit.prompt.title} terms={terms} />
                      </span>
                      <span className="text-xs text-muted">
                        <Highlight text={hit.prompt.category} terms={terms} />
                      </span>
                    </span>
                    {hit.snippet && (
                      <span className="line-clamp-2 text-xs leading-relaxed text-muted">
                        <Highlight text={hit.snippet} terms={terms} />
                      </span>
                    )}
                    <span className="text-xs text-muted">
                      v{hit.prompt.version} · {relativeTime(hit.prompt.lastUpdatedTime)} · matched in{' '}
                      {hit.fields.map(f => MATCH_FIELD_LABEL[f]).join(', ')}
                    </span>
                  </span>
                  <LlmMarks llms={hit.prompt.llmTypes} size={16} max={4} className="mt-0.5" />
                </div>
                <span aria-hidden className="shrink-0">
                  <CopyPromptButton prompt={hit.prompt} returnFocus={focusSearch} />
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
