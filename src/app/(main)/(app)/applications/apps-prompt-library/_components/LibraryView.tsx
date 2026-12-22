'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, Dropdown, Header, Kbd, Label, SearchField, Separator, Skeleton, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { Archive, ChevronDown, CircleAlert, Globe, Library, Plus, SearchX } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { PageActions, usePageTitle } from '@/components/frame/PageTitleContext';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { isTypingTarget } from '@/lib/unsavedTyping';
import type { LlmType } from '@/types/promptLibrary';
import { LlmMark } from './LlmMark';
import { AddModelDialog } from './AddModelDialog';
import { NewPromptDialog } from './NewPromptDialog';
import { PromptDrawer } from './PromptDrawer';
import { PromptList } from './PromptList';
import { SearchResults, usePromptSearch } from './PromptSearch';
import { pluralise } from '../_lib/format';

type Scope = 'all' | 'mine' | 'shared';
const BASE = '/applications/apps-prompt-library';

/**
 * Opens `?prompt=<id>`, then CONSUMES the parameter.
 *
 * That parameter is how a deep link lands (the public share page's "Open in
 * Bluu Backend"). Left in place, closing the prompt and clicking the same link
 * again would navigate to an identical URL and nothing would happen, so it is
 * stripped with `replaceState`: no navigation, no history entry.
 */
function DeepLink({ open }: { open: (id: string) => void }) {
  const requested = useSearchParams().get('prompt');
  useEffect(() => {
    if (!requested) return;
    open(requested);
    const url = new URL(window.location.href);
    url.searchParams.delete('prompt');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [requested, open]);
  return null;
}

/**
 * The whole library: a filter bar over one list grouped by category.
 *
 * `/`, `/[llm]` and the old `/[llm]/[id]` links all render this; the route only
 * says which model is chosen and which prompt is open to begin with.
 */
export function LibraryView({ initialModel, initialPromptId }: { initialModel?: LlmType; initialPromptId?: string }) {
  const { prompts, models, modelsById, loading, error, refresh } = usePromptLibrary();
  const { user } = useAuth();
  const myUid = user?.uid ?? '';

  const [scope, setScope] = useState<Scope>('all');
  const [model, setModel] = useState<LlmType | null>(initialModel ?? null);
  const [publicOnly, setPublicOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [openPromptId, setOpenPromptId] = useState<string | null>(initialPromptId ?? null);
  const [creating, setCreating] = useState(false);
  const [addingModel, setAddingModel] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const open = useCallback((id: string) => setOpenPromptId(id), []);
  const search = usePromptSearch(model, open);

  const llm = model ? modelsById[model] : undefined;
  // A chosen model's name is the page title, once the library has loaded.
  usePageTitle({ record: model ? (llm?.name ?? (loading ? null : model)) : null });
  const unregistered = Boolean(model) && !loading && models.length > 0 && !llm;

  const chooseModel = (next: LlmType | null) => {
    setModel(next);
    // The URL follows without navigating, which would remount the view.
    window.history.replaceState(window.history.state, '', next ? `${BASE}/${next}` : BASE);
  };

  // `/` puts the cursor in search, unless something is open over the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || isTypingTarget(e.target)) return;
      // Not `alertdialog`: a toast is one, and it covers nothing.
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const inModel = useMemo(
    () => (model ? prompts.filter(p => p.llmTypes.includes(model)) : prompts),
    [prompts, model],
  );
  const archivedCount = useMemo(() => inModel.filter(p => p.isArchived).length, [inModel]);
  const listed = useMemo(() => inModel.filter(p => showArchived || !p.isArchived), [inModel, showArchived]);
  // "Created by me" is authorship; "Shared with me" is everything visible that someone else wrote.
  const counts = useMemo(() => {
    const mine = listed.filter(p => p.createdBy === myUid).length;
    return { all: listed.length, mine, shared: listed.length - mine };
  }, [listed, myUid]);
  // Every live link, whatever else is filtered: "what have we put on the internet?"
  const publicCount = useMemo(() => prompts.filter(p => p.shareId && !p.isArchived).length, [prompts]);
  // A prompt targeting three models counts once under each of them.
  const modelCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of prompts) {
      if (p.isArchived || (scope !== 'all' && (scope === 'mine') !== (p.createdBy === myUid))) continue;
      for (const id of p.llmTypes) map[id] = (map[id] ?? 0) + 1;
    }
    return map;
  }, [prompts, scope, myUid]);

  const visible = useMemo(
    () =>
      listed.filter(
        p =>
          (scope === 'all' || (scope === 'mine') === (p.createdBy === myUid)) &&
          (!publicOnly || (p.shareId && !p.isArchived)),
      ),
    [listed, scope, myUid, publicOnly],
  );
  const categoryCount = useMemo(() => new Set(visible.map(p => p.category || 'Uncategorised')).size, [visible]);

  const filtered = scope !== 'all' || model !== null || publicOnly || showArchived || search.query !== '';
  const clearFilters = () => {
    setScope('all');
    setPublicOnly(false);
    setShowArchived(false);
    search.change('');
    chooseModel(null);
  };

  const newButton = (
    <Button variant="primary" size="sm" onPress={() => setCreating(true)} isDisabled={loading}>
      <Plus className="size-4" aria-hidden /> New prompt
    </Button>
  );

  return (
    <>
      <PageActions>{newButton}</PageActions>
      <Suspense fallback={null}>
        <DeepLink open={open} />
      </Suspense>

      <div className="flex w-full max-w-5xl flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            value={search.query}
            onChange={search.change}
            aria-label="Search every prompt"
            className="min-w-64 flex-1"
          >
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input ref={searchRef} placeholder="Search prompts" {...search.inputProps} />
              <SearchField.ClearButton />
              {!search.query && (
                <Kbd className="mr-2 hidden sm:inline-flex" aria-hidden>
                  <Kbd.Content>/</Kbd.Content>
                </Kbd>
              )}
            </SearchField.Group>
          </SearchField>

          <ToggleButtonGroup
            aria-label="Which prompts to show"
            size="sm"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[scope]}
            onSelectionChange={keys => setScope([...keys][0] as Scope)}
          >
            {(
              [
                ['all', 'All'],
                ['mine', 'Created by me'],
                ['shared', 'Shared with me'],
              ] as const
            ).map(([id, label], i) => (
              <ToggleButton key={id} id={id}>
                {i > 0 && <ToggleButtonGroup.Separator />}
                {label} <span className="tabular-nums text-muted">{counts[id]}</span>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Dropdown>
            <Button variant={model ? 'secondary' : 'tertiary'} size="sm">
              Model: {model ? (llm?.name ?? model) : 'All'}
              <ChevronDown className="size-4" aria-hidden />
            </Button>
            <Dropdown.Popover placement="bottom start" className="min-w-60">
              <Dropdown.Menu
                onAction={key => {
                  if (key === 'add-model') setAddingModel(true);
                  else chooseModel(key === 'all-models' ? null : String(key));
                }}
              >
                <Dropdown.Section selectionMode="single" selectedKeys={[model ?? 'all-models']}>
                  <Header className="sr-only">Model</Header>
                  <Dropdown.Item id="all-models" textValue="All models">
                    <Label>All models</Label>
                    <Dropdown.ItemIndicator />
                  </Dropdown.Item>
                  {models.map(m => (
                    <Dropdown.Item key={m.id} id={m.id} textValue={m.name}>
                      <LlmMark llm={m.id} size={18} />
                      <Label>{m.name}</Label>
                      <span className="ml-auto text-xs tabular-nums text-muted">{modelCounts[m.id] ?? 0}</span>
                      <Dropdown.ItemIndicator />
                    </Dropdown.Item>
                  ))}
                </Dropdown.Section>
                <Separator />
                <Dropdown.Item id="add-model" textValue="Add a model">
                  <Plus className="size-4" aria-hidden />
                  <Label>Add a model</Label>
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>

          <ToggleButton size="sm" isSelected={publicOnly} onChange={setPublicOnly}>
            <Globe className="size-4" aria-hidden />
            Public links <span className="tabular-nums text-muted">{publicCount}</span>
          </ToggleButton>

          {archivedCount > 0 && (
            <ToggleButton size="sm" isSelected={showArchived} onChange={setShowArchived}>
              <Archive className="size-4" aria-hidden />
              Archived <span className="tabular-nums text-muted">{archivedCount}</span>
            </ToggleButton>
          )}

          {filtered && (
            <Button variant="ghost" size="sm" className="ml-auto" onPress={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>

        <p id="prompt-search-hint" className="sr-only">
          Words are combined — every word must match somewhere. Wrap a phrase in quotes for an exact match. Use the up
          and down arrows to move through results and Enter to open one.
        </p>
        {/* Mounted for the page's whole life, so its first message is announced. */}
        <p aria-live="polite" className="sr-only">
          {search.searching
            ? `${search.ordered.length} ${search.ordered.length === 1 ? 'prompt matches' : 'prompts match'}`
            : ''}
        </p>

        {unregistered && (
          <p className="rounded-xl bg-default px-3 py-2 text-sm text-muted">
            No model type called “{model}” is registered. Any prompts already on it are still listed below.
          </p>
        )}

        {loading ? (
          <div className="flex flex-col gap-2" aria-label="Loading prompts">
            {[0, 1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-11 rounded-xl" />
            ))}
          </div>
        ) : error && prompts.length === 0 ? (
          <PageEmptyState
            tone="danger"
            icon={CircleAlert}
            title="Couldn't load the library"
            description={error}
            action={
              <Button variant="secondary" onPress={() => void refresh()}>
                Retry
              </Button>
            }
          />
        ) : (
          <>
            {error && (
              <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground">
                {error}
              </p>
            )}
            {search.searching ? (
              <SearchResults search={search} />
            ) : visible.length > 0 ? (
              <>
                <p className="px-3 text-xs tabular-nums text-muted">
                  {pluralise(visible.length, 'prompt')} in {pluralise(categoryCount, 'category', 'categories')}
                </p>
                <PromptList
                  prompts={visible}
                  myUid={myUid}
                  withCopyLink={publicOnly}
                  onOpen={open}
                />
              </>
            ) : prompts.length === 0 ? (
              <PageEmptyState
                icon={Library}
                title="No prompts yet"
                description="Prompts you create, and ones colleagues share with you, show up here."
                action={newButton}
              />
            ) : (
              <PageEmptyState
                icon={SearchX}
                title={
                  publicOnly
                    ? 'No public links here'
                    : scope === 'mine'
                      ? 'You haven’t created any prompts here yet'
                      : scope === 'shared'
                        ? 'Nothing here has been shared with you'
                        : `No ${llm?.name ?? model ?? ''} prompts yet`
                }
                description={
                  publicOnly ? 'Turn one on from a prompt’s Share button.' : 'Filters are hiding the rest.'
                }
                action={
                  <Button variant="secondary" onPress={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            )}
          </>
        )}
      </div>

      <NewPromptDialog open={creating} onOpenChange={setCreating} defaultLlm={model ?? undefined} onCreated={open} />
      <AddModelDialog open={addingModel} onOpenChange={setAddingModel} />
      <PromptDrawer promptId={openPromptId} onClose={() => setOpenPromptId(null)} />
    </>
  );
}
