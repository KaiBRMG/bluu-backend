'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { useUserName } from '@/hooks/useUserName';
import {
  MATCH_FIELD_LABEL,
  PromptSearchIndex,
  parseQuery,
  searchPrompts,
  type PromptSearchHit,
} from '@/lib/promptSearch';
import { type LlmType } from '@/types/promptLibrary';
import { LlmMarks } from './LlmMark';
import { Highlight } from './Highlight';
import { relativeTime } from '../_lib/format';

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
      onOpen(ordered[activeIndex].prompt.id);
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

export function SearchResults({ search }: { search: ReturnType<typeof usePromptSearch> }) {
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
        {ordered.length > 0 ? ' · Enter to open' : ''}
      </p>

      {ordered.length === 0 ? (
        <p className="px-3 py-6 text-sm text-muted">No prompt matches every word. Try fewer words.</p>
      ) : (
        <ul ref={listRef} id={SEARCH_LIST_ID} role="listbox" aria-label="Search results" className="flex flex-col">
          {ordered.map((hit, i) => (
            // The option role sits on the <li>: a listbox owns its options
            // directly, and the whole row is the target.
            <li
              key={hit.prompt.id}
              id={optionId(hit)}
              role="option"
              aria-selected={i === activeIndex}
              data-active={i === activeIndex}
              onMouseEnter={() => setActive(i)}
              onClick={() => open(hit.prompt.id)}
              className="flex cursor-pointer flex-col rounded-xl px-3 py-2.5 data-[active=true]:bg-default"
            >
              {i === firstElsewhere && (
                <span className="mb-2 border-b border-separator pb-1 text-xs font-semibold text-muted">
                  In other models
                </span>
              )}
              <span className="flex min-w-0 items-start gap-3">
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
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
