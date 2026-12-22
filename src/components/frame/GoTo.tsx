'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { Button, Kbd, ListBox, Modal, SearchField } from '@heroui/react';
// HeroUI's own Autocomplete is a select-style popover. The command-palette
// wiring — focus stays in the search field while the arrow keys move through
// the list — is React Aria's, which HeroUI's SearchField and ListBox are built on.
import { Autocomplete, useFilter } from 'react-aria-components';
import { GO_TO_ROUTES, canOpenRoute, resolveRoute, type RouteAccess, type RouteEntry } from '@/lib/routes';
import { PageIcon } from '@/components/PageIcon';
import { useOpenRoute } from './useOpenRoute';

const RECENT_KEY = 'goto_recent';
const RECENT_MAX = 8;

/**
 * Is a page's Radix modal layer open — a Dialog, AlertDialog, Sheet, menu or
 * Select on a page not yet redesigned? Radix sets `pointer-events: none` on
 * `<body>` for exactly as long as one is, and nothing else here does.
 * Go to then waits for it to close (REDESIGN.md §3.5): the Phase 0 overlay test
 * showed Radix's focus trap keeping focus — and typing — out of Go to, and one
 * Esc closing both layers. Goes with Radix in Phase 10.
 */
function isRadixModalOpen(): boolean {
  return document.body.style.pointerEvents === 'none';
}

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * *Go to* — find a page by name, from the header or with Cmd/Ctrl+K.
 *
 * It lists what this person can open, by full name ("CA Portal · Dashboard"),
 * recent pages first. It works from permissions already in memory: **no API call
 * and no Firestore read**, and it finds pages only (REDESIGN.md §4.2, D13).
 */
export default function GoTo({ access }: { access: RouteAccess }) {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();
  const openRoute = useOpenRoute();
  const { contains } = useFilter({ sensitivity: 'base' });

  // Remember where this person has been, for the "recent first" order.
  useEffect(() => {
    const id = resolveRoute(pathname)?.id;
    if (!id) return;
    const next = [id, ...readRecent().filter(r => r !== id)].slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        // Left alone, so the key keeps its native meaning in the dialog's fields.
        if (isRadixModalOpen()) return;
        e.preventDefault();
        setIsOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The embed bar's `+` and Cmd/Ctrl+T (desktop 1.2.0+).
  useEffect(
    () => window.electronAPI?.shellTabs?.onGoTo(() => { if (!isRadixModalOpen()) setIsOpen(true); }),
    [],
  );

  // Re-read the recent list each time the dialog opens, however it was opened
  // (the button, Cmd/Ctrl+K or the embed bar) — adjusted during render, not in an effect.
  const [recent, setRecent] = useState<string[]>([]);
  const [readOnOpen, setReadOnOpen] = useState(false);
  if (isOpen !== readOnOpen) {
    setReadOnOpen(isOpen);
    if (isOpen) setRecent(readRecent());
  }

  const items = useMemo(() => {
    const rank = (e: RouteEntry) => {
      const i = recent.indexOf(e.id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    // Recent first, then the sidebar's own order (`sort` is stable).
    return GO_TO_ROUTES.filter(e => canOpenRoute(e, access)).sort((a, b) => rank(a) - rank(b));
  }, [recent, access]);

  return (
    <Modal isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button variant="secondary" size="sm" className="shrink-0 gap-2" aria-label="Go to a page">
        <Search className="size-4" aria-hidden />
        <span className="hidden min-[1100px]:inline">Go to</span>
        <Kbd className="hidden min-[1100px]:inline-flex" variant="light">
          <Kbd.Abbr keyValue="command" />
          <Kbd.Content>K</Kbd.Content>
        </Kbd>
      </Button>
      <Modal.Backdrop>
        <Modal.Container placement="top" size="md">
          <Modal.Dialog aria-label="Go to a page" className="overflow-hidden p-0">
            <Autocomplete filter={contains}>
              <SearchField autoFocus aria-label="Search pages" className="w-full border-b border-separator p-3">
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="Go to a page…" />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
              <ListBox
                aria-label="Pages"
                items={items}
                className="max-h-80 overflow-y-auto p-2"
                renderEmptyState={() => <p className="px-3 py-6 text-center text-sm text-muted">No page matches that.</p>}
                onAction={key => {
                  const entry = items.find(e => e.id === key);
                  if (!entry) return;
                  setIsOpen(false);
                  void openRoute(entry);
                }}
              >
                {entry => (
                  <ListBox.Item id={entry.id} textValue={entry.fullName}>
                    <PageIcon name={entry.icon ?? undefined} className="size-4 shrink-0 text-muted" />
                    <span className="truncate">{entry.fullName}</span>
                  </ListBox.Item>
                )}
              </ListBox>
            </Autocomplete>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
