'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, Dropdown, Header, Kbd, Label, SearchField, Separator, Tabs, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { Archive, ChevronDown, CircleAlert, Globe, Library, Plus, SearchX, Star } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { PageActions, usePageTitle } from '@/components/frame/PageTitleContext';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import type { LlmType, PromptDocument } from '@/types/promptLibrary';
import { LlmMark } from './LlmMark';
import { AddModelDialog } from './AddModelDialog';
import { NewPromptDialog } from './NewPromptDialog';
import { PromptDrawer } from './PromptDrawer';
import { PromptCards, PromptCardsSkeleton } from './PromptCards';
import { QuickCopy } from './QuickCopy';
import { SearchResults, usePromptSearch } from './PromptSearch';
import { useSlashFocus } from '@/hooks/useSlashFocus';

type Scope = 'all' | 'mine' | 'shared';
/** Tab ids. Prefixed, so a category that someone names "all" cannot collide. */
const ALL = 'all';
const tabId = (category: string) => `category:${category}`;
const categoryOf = (p: PromptDocument) => p.category || 'Uncategorised';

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
 * The whole library: a filter bar, the categories as tabs, and the prompts as
 * cards that can be copied without being opened.
 *
 * Both libraries render this; `lib` says what their prompts carry. In the Prompt
 * Library, `/`, `/[llm]` and the old `/[llm]/[id]` links all lead here: the route
 * only says which model is chosen and which prompt is open to begin with.
 */
export function LibraryView({ initialModel, initialPromptId }: { initialModel?: LlmType; initialPromptId?: string }) {
  const { lib, prompts, favourites, models, modelsById, loading, error, refresh, revalidate } = usePromptLibrary();
  const { user } = useAuth();
  const myUid = user?.uid ?? '';

  const [scope, setScope] = useState<Scope>('all');
  const [model, setModel] = useState<LlmType | null>(initialModel ?? null);
  const [category, setCategory] = useState(ALL);
  const [favouritesOnly, setFavouritesOnly] = useState(false);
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
    if (!lib.hasModels) return;
    setModel(next);
    // The URL follows without navigating, which would remount the view.
    window.history.replaceState(window.history.state, '', next ? `${lib.basePath}/${next}` : lib.basePath);
  };

  useSlashFocus(searchRef);

  // Copy hands out the text held here, so it is checked whenever someone comes
  // back to the page. Never under an open prompt or form: the drawer's draft is
  // measured against the versions it opened with.
  const settled = openPromptId === null && !creating;
  useEffect(() => {
    if (!settled) return;
    const check = () => {
      if (document.visibilityState === 'visible') void revalidate();
    };
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [settled, revalidate]);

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

  const starred = useMemo(() => new Set(favourites), [favourites]);
  const favouriteCount = useMemo(
    () => prompts.filter(p => starred.has(p.id) && !p.isArchived).length,
    [prompts, starred],
  );

  // Newest first. Everything but the category, which counts what is left.
  const matching = useMemo(
    () =>
      listed
        .filter(
          p =>
            (scope === 'all' || (scope === 'mine') === (p.createdBy === myUid)) &&
            (!favouritesOnly || starred.has(p.id)) &&
            (!publicOnly || (p.shareId && !p.isArchived)),
        )
        .sort((a, b) => b.lastUpdatedTime.localeCompare(a.lastUpdatedTime)),
    [listed, scope, myUid, favouritesOnly, starred, publicOnly],
  );
  // By name, so a category keeps its place however often its prompts are edited.
  const tabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of matching) counts.set(categoryOf(p), (counts.get(categoryOf(p)) ?? 0) + 1);
    const byName = [...counts].sort(([x], [y]) => x.localeCompare(y));
    return [
      { id: ALL, label: 'All', count: matching.length },
      ...byName.map(([name, count]) => ({ id: tabId(name), label: name, count })),
    ];
  }, [matching]);
  // Another filter can empty the chosen category; its tab is gone, so show all.
  const tab = tabs.some(t => t.id === category) ? category : ALL;
  const visible = tab === ALL ? matching : matching.filter(p => tabId(categoryOf(p)) === tab);

  const filtered =
    scope !== 'all' ||
    model !== null ||
    tab !== ALL ||
    favouritesOnly ||
    publicOnly ||
    showArchived ||
    search.query !== '';
  const clearFilters = () => {
    setScope('all');
    setCategory(ALL);
    setFavouritesOnly(false);
    setPublicOnly(false);
    setShowArchived(false);
    search.change('');
    chooseModel(null);
  };

  const noFavourites = favouritesOnly && favouriteCount === 0;
  let emptyTitle = model ? `No ${llm?.name ?? model} prompts yet` : 'No prompts here yet';
  if (noFavourites) emptyTitle = 'No favourites yet';
  else if (favouritesOnly) emptyTitle = 'No favourites match these filters';
  else if (publicOnly) emptyTitle = 'No public links here';
  else if (scope === 'mine') emptyTitle = 'You haven’t created any prompts here yet';
  else if (scope === 'shared') emptyTitle = 'Nothing here has been shared with you';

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

      <div className="flex w-full max-w-7xl flex-col gap-4">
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
          {lib.hasModels && (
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
          )}

          <ToggleButton size="sm" isSelected={favouritesOnly} onChange={setFavouritesOnly}>
            <Star className="size-4" aria-hidden />
            Favourites <span className="tabular-nums text-muted">{favouriteCount}</span>
          </ToggleButton>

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
          and down arrows to move through results, Enter to open one, and Control or Command with Enter to copy it.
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
          <PromptCardsSkeleton />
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
              <SearchResults search={search} focusSearch={() => searchRef.current?.focus()} />
            ) : visible.length > 0 ? (
              <Tabs selectedKey={tab} onSelectionChange={key => setCategory(String(key))} className="gap-4">
                <Tabs.ListContainer className="w-fit max-w-full">
                  <Tabs.List aria-label="Category">
                    {tabs.map(({ id, label, count }) => (
                      <Tabs.Tab key={id} id={id} className="w-auto gap-1.5 whitespace-nowrap">
                        {label} <span className="tabular-nums text-muted">{count}</span>
                        <Tabs.Indicator />
                      </Tabs.Tab>
                    ))}
                  </Tabs.List>
                </Tabs.ListContainer>
                <Tabs.Panel id={tab} className="flex flex-col gap-6 p-0">
                  {!filtered && <QuickCopy />}
                  <PromptCards prompts={visible} myUid={myUid} withCopyLink={publicOnly} onOpen={open} />
                </Tabs.Panel>
              </Tabs>
            ) : prompts.length === 0 ? (
              <PageEmptyState
                icon={Library}
                title="No prompts yet"
                description="Prompts you create, and ones colleagues share with you, show up here."
                action={newButton}
              />
            ) : (
              <PageEmptyState
                icon={noFavourites ? Star : SearchX}
                title={emptyTitle}
                description={
                  noFavourites
                    ? 'Press the star on a prompt to keep it one press away. Only you see your favourites.'
                    : publicOnly && publicCount === 0
                      ? 'Turn one on from a prompt’s Share button.'
                      : 'Filters are hiding the rest.'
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
      {lib.hasModels && <AddModelDialog open={addingModel} onOpenChange={setAddingModel} />}
      <PromptDrawer promptId={openPromptId} onClose={() => setOpenPromptId(null)} />
    </>
  );
}
