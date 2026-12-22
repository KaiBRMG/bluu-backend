'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  GitCompare,
  Link2,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  RotateCcw,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  AlertDialog,
  Button,
  Chip,
  Drawer,
  Dropdown,
  Label,
  Skeleton,
  TextArea,
  TextField,
  ToggleButton,
  toast,
} from '@heroui/react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { useUserData } from '@/hooks/useUserData';
import { useUserName } from '@/hooks/useUserName';
import { resolveUserName } from '@/components/DeletedUser';
import { hasRichFormatting, htmlToPlainText, promptBodyHtml } from '@/lib/promptHtml';
import { MAX_EDIT_NOTE_LENGTH, type PromptVersion } from '@/types/promptLibrary';
import { LlmMarks } from './LlmMark';
import { DiffLegend, DiffView } from './DiffView';
import { EditMetaDialog } from './EditMetaDialog';
import { AccessCount, SharePromptDialog } from './SharePromptDialog';
import { copyText } from '@/lib/copyText';
import { promptShareUrl } from '@/lib/promptShareUrl';
import { RichPromptEditor, type RichPromptEditorHandle } from '@/components/rich-text/RichPromptEditor';
import { absoluteDateTime, relativeTime, wordCount } from '../_lib/format';

/**
 * One prompt, in a wide drawer over the library it was opened from.
 *
 * The draft lives in the body, but Escape, the backdrop, the close button and a
 * drag are the Drawer's. The body registers a guard here so every way out routes
 * through the same confirmation: the drawer is controlled, so refusing a close
 * is simply not changing `promptId`.
 */
export function PromptDrawer({ promptId, onClose }: { promptId: string | null; onClose: () => void }) {
  const guard = useRef<(() => boolean) | null>(null);
  const registerGuard = useCallback((fn: (() => boolean) | null) => {
    guard.current = fn;
  }, []);

  // The last prompt stays on screen while the drawer slides away.
  const [shownId, setShownId] = useState(promptId);
  if (promptId !== null && promptId !== shownId) setShownId(promptId);

  return (
      <Drawer.Backdrop
        isOpen={promptId !== null}
        onOpenChange={open => {
          if (open || (guard.current && !guard.current())) return;
          onClose();
        }}
      >
        <Drawer.Content placement="right">
          <Drawer.Dialog className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:w-[min(72rem,96vw)] sm:max-w-none">
            {/* Remounted per prompt, so every open starts from a clean draft. */}
            {/* No drag-to-dismiss: HeroUI starts one anywhere outside the body,
                and a refused dismiss (unsaved edits) leaves the drawer where it
                was dragged. `contents`, so the wrapper adds no box. */}
            <div className="contents" onPointerDown={e => e.stopPropagation()}>
              {shownId && (
                <PromptBody key={shownId} promptId={shownId} onClose={onClose} registerGuard={registerGuard} />
              )}
            </div>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
  );
}

function PromptBody({
  promptId,
  onClose,
  registerGuard,
}: {
  promptId: string;
  onClose: () => void;
  registerGuard: (fn: (() => boolean) | null) => void;
}) {
  const {
    prompts,
    loading,
    refresh,
    getVersions,
    saveVersion,
    overwriteVersion,
    updateMeta,
    removePrompt,
  } = usePromptLibrary();
  const { names } = useUserName();
  const { userData } = useUserData();

  const prompt = useMemo(() => prompts.find(p => p.id === promptId) ?? null, [prompts, promptId]);

  const [versions, setVersions] = useState<PromptVersion[] | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [draftHtml, setDraftHtml] = useState('');
  /** What the editor settled on for `baseline.version`; the dirty comparison. */
  const [baseline, setBaseline] = useState<{ version: number | null; html: string }>({
    version: null,
    html: '',
  });
  const [editNote, setEditNote] = useState('');
  /**
   * Which save is in flight, not merely whether one is. Both buttons sit side
   * by side, so a shared boolean put "Saving…" on both of them and left the
   * author unable to tell which act they had actually asked for.
   */
  const [savingKind, setSavingKind] = useState<'new' | 'current' | null>(null);
  const saving = savingKind !== null;
  const [showDiff, setShowDiff] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [sharingOpen, setSharingOpen] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingVersion, setPendingVersion] = useState<number | null>(null);
  const [pendingClose, setPendingClose] = useState(false);
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null);

  const editorRef = useRef<RichPromptEditorHandle>(null);
  // The note field is pre-filled with the version's stored note exactly once per
  // card. Latched, because the history effect can re-run and must not overwrite
  // what the author has typed since — including a note they deliberately
  // cleared, which `editNote || stored` alone would silently refill.
  const noteSeeded = useRef(false);
  // Read inside the editor's change handler, which is created before `viewing`
  // has settled. Only `show` writes the two, so they cannot disagree.
  const viewingRef = useRef<number | null>(null);
  const show = useCallback((version: number) => {
    viewingRef.current = version;
    setViewing(version);
  }, []);

  // Client-side admin guess: it only decides whether the destructive item is
  // rendered. The route itself requires the admin claim.
  const isAdmin = userData?.groups?.includes('admin') === true;

  // Edit controls are REMOVED for a viewer, not disabled. The server enforces the
  // same rule on every write; this only decides what is drawn.
  const canEdit = prompt?.myRole === 'edit';

  const headVersion = prompt?.version ?? null;

  // History is fetched only when a prompt is opened, then memoised for the session.
  useEffect(() => {
    let cancelled = false;
    getVersions(promptId)
      .then(list => {
        if (cancelled) return;
        setVersions(list);
        const initial = list[0]?.version ?? headVersion;
        if (viewingRef.current === null && initial !== null) show(initial);
        // The note box opens on the note this version already carries, so an
        // edit revises the record rather than starting from a blank field and
        // quietly replacing it with nothing.
        if (!noteSeeded.current) {
          noteSeeded.current = true;
          setEditNote(list.find(v => v.version === initial)?.editNote ?? '');
        }
      })
      .catch(err => toast.danger(err instanceof Error ? err.message : 'Failed to load history'));
    return () => {
      cancelled = true;
    };
  }, [promptId, headVersion, getVersions, show]);

  const current = useMemo(
    () => versions?.find(v => v.version === viewing) ?? null,
    [versions, viewing]
  );

  const handleEditorChange = useCallback((html: string) => {
    setDraftHtml(html);
    // The FIRST value the editor publishes for a version is that version's
    // unchanged form — see the seed note in RichPromptEditor.
    setBaseline(b => (b.version === viewingRef.current ? b : { version: viewingRef.current, html }));
  }, []);

  const draftText = useMemo(() => htmlToPlainText(draftHtml), [draftHtml]);
  const dirty =
    current !== null && baseline.version === current.version && draftHtml !== baseline.html;
  /** The note alone can be edited — that is a change worth saving, but only to
   *  the version it belongs to; a new version of unchanged text is not one. */
  const noteDirty = current !== null && editNote.trim() !== current.editNote;
  const unsaved = dirty || noteDirty;

  const isLatest = versions !== null && viewing === versions[0]?.version;
  const index = versions?.findIndex(v => v.version === viewing) ?? -1;
  const older = index >= 0 && versions ? versions[index + 1] : undefined;
  const newer = index > 0 && versions ? versions[index - 1] : undefined;

  const basis = useMemo(
    () =>
      current?.basedOn != null ? (versions?.find(v => v.version === current.basedOn) ?? null) : null,
    [current, versions]
  );

  /**
   * Puts a version on screen, unconditionally.
   *
   * The editor owns its own DOM while you type, so this pushes the body in
   * imperatively. `viewingRef` is advanced FIRST because the editor echoes the
   * new body back synchronously, and that echo is what becomes the version's
   * "unchanged" baseline — attribute it to the old version and every subsequent
   * keystroke would read as clean.
   */
  const switchTo = useCallback(
    (version: number) => {
      const target = versions?.find(v => v.version === version);
      setShowDiff(false);
      show(version);
      setBaseline({ version: null, html: '' });
      // The note follows the version, both on a switch and on a revert: it is
      // that version's note, not a scratch field that survives the move.
      setEditNote(target?.editNote ?? '');
      if (target) editorRef.current?.setHtml(promptBodyHtml(target.text, target.textHtml));
    },
    [versions, show]
  );

  const goToVersion = useCallback(
    (version: number) => {
      if (unsaved) {
        setPendingVersion(version);
        return;
      }
      switchTo(version);
    },
    [unsaved, switchTo]
  );

  const handleSave = useCallback(async () => {
    if (!prompt || !current || !dirty || saving) return;
    setSavingKind('new');
    try {
      const { version } = await saveVersion(prompt.id, {
        text: draftText,
        // Plain prompts stay plain in Firestore — `textHtml` is only written
        // once someone actually applies a mark.
        textHtml: hasRichFormatting(draftHtml) ? draftHtml : null,
        editNote: editNote.trim(),
        basedOn: current.version,
      });
      setVersions(prev => (prev ? [version, ...prev] : [version]));
      setShowDiff(false);
      show(version.version);
      setBaseline({ version: null, html: '' });
      setEditNote(version.editNote);
      editorRef.current?.setHtml(promptBodyHtml(version.text, version.textHtml));
      // The button pressed leaves with the save bar; focus must not go with it.
      editorRef.current?.focus();
      toast.success(`Saved as v${version.version}`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSavingKind(null);
    }
  }, [prompt, current, dirty, draftText, draftHtml, editNote, saving, saveVersion, show]);

  /**
   * Writes the edit back into the version on screen instead of cutting a new
   * one — the correction path, for a typo or a better-worded note.
   *
   * It replaces that version's note rather than adding to it, which is why the
   * field is pre-filled: an author edits the note that is there, and a save is
   * never a silent deletion of one.
   */
  const handleSaveCurrent = useCallback(async () => {
    if (!prompt || !current || !(dirty || noteDirty) || saving) return;
    setSavingKind('current');
    try {
      const { version } = await overwriteVersion(prompt.id, {
        text: draftText,
        textHtml: hasRichFormatting(draftHtml) ? draftHtml : null,
        editNote: editNote.trim(),
        version: current.version,
      });
      setVersions(prev =>
        prev ? prev.map(v => (v.version === version.version ? version : v)) : [version]
      );
      setShowDiff(false);
      // The version did not move, so only the baseline has to be re-taken —
      // the editor is already showing exactly what was just stored.
      setBaseline({ version: null, html: '' });
      setEditNote(version.editNote);
      editorRef.current?.setHtml(promptBodyHtml(version.text, version.textHtml));
      editorRef.current?.focus();
      toast.success(`v${version.version} updated`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSavingKind(null);
    }
  }, [
    prompt,
    current,
    dirty,
    noteDirty,
    draftText,
    draftHtml,
    editNote,
    saving,
    overwriteVersion,
  ]);

  // Any modal that is currently covering the editor. The shortcut below is bound
  // to the window, so without this it would cut a version behind an open dialog.
  const blocked = sharingOpen || editingMeta || confirmDelete || pendingVersion !== null || pendingClose;

  // Ctrl/Cmd+S is the reflex for a text editor; honouring it stops the browser
  // save dialog from stealing the keystroke.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (blocked) return;
        // Ctrl+S keeps its meaning — a new version — while there is new text to
        // put in one. With only the note touched there is no new version to
        // cut, so it saves the note where it belongs: on this version.
        void (dirty ? handleSave() : handleSaveCurrent());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, handleSaveCurrent, dirty, blocked]);

  // Unsaved text is only in this component; warn before the tab takes it away.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Every way out is the Drawer's to handle, so it needs to know whether
  // closing is currently safe.
  useEffect(() => {
    registerGuard(() => {
      if (!unsaved) return true;
      setPendingClose(true);
      return false;
    });
    return () => registerGuard(null);
  }, [unsaved, registerGuard]);

  const copy = async () => {
    if (await copyText(draftText)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } else {
      toast.danger('Could not copy to the clipboard');
    }
  };

  /**
   * Copies the public link that already exists. Viewers get only this: minting
   * or withdrawing a link is an editor's act, done from the Share dialog, so
   * copying never issues a request.
   */
  const copyLink = async () => {
    if (!prompt?.shareId) return;
    if (await copyText(promptShareUrl(prompt.shareId))) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1600);
      toast.success('Link copied');
    } else {
      toast.danger('Could not copy the link');
    }
  };

  const toggleArchive = async () => {
    if (!prompt) return;
    try {
      await updateMeta(prompt.id, { isArchived: !prompt.isArchived });
      toast.success(prompt.isArchived ? 'Prompt restored' : 'Prompt archived');
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to update the prompt');
    }
  };

  /** Closes past the unsaved-changes guard, for the two paths that have already
   *  asked: an explicit discard, and a delete that took the draft with it. */
  const forceClose = useCallback(() => {
    registerGuard(null);
    onClose();
  }, [registerGuard, onClose]);

  const destroy = async () => {
    if (!prompt) return;
    try {
      await removePrompt(prompt.id);
      toast.success('Prompt deleted');
      forceClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to delete the prompt');
    }
  };

  if (!prompt) {
    return (
      <>
        <Drawer.CloseTrigger />
        <div className="p-5">
          <Drawer.Heading>{loading ? 'Loading…' : 'Prompt not found'}</Drawer.Heading>
          <p className="text-sm text-muted">
            {loading ? 'Fetching the prompt library.' : 'It may have been deleted, or it isn’t shared with you.'}
          </p>
        </div>
        <div className="p-5">
          {loading ? (
            <Skeleton className="h-40 rounded-xl" />
          ) : (
            <div className="flex gap-2">
              <Button variant="secondary" onPress={() => void refresh()}>
                Reload the library
              </Button>
              <Button variant="tertiary" onPress={onClose}>
                Close
              </Button>
            </div>
          )}
        </div>
      </>
    );
  }

  const noteOnScreen = current?.editNote?.trim() ?? '';

  return (
    <>
      <Drawer.CloseTrigger />
      {/* ── Identity ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 border-b border-separator p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pr-10">
          <div className="min-w-0">
            <Drawer.Heading className="truncate text-xl font-semibold">{prompt.title}</Drawer.Heading>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="text-foreground">{prompt.category}</span>
              <LlmMarks llms={prompt.llmTypes} size={14} max={8} />
              {prompt.isArchived && <Chip size="sm">Archived</Chip>}
              {/* Role, stated on the face of it: a viewer should know before
                  reaching for an edit that is not there, and an admin reading
                  outside any grant should know they are. */}
              {prompt.myRole === 'view' && <Chip size="sm">View only</Chip>}
              {prompt.viaAdmin && <Chip size="sm">Admin access</Chip>}
              {/* Readable by anyone holding a URL: said here, not only in a menu. */}
              {prompt.shareId && (
                <Chip size="sm" color="accent" variant="soft">
                  Shared link active
                </Chip>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" size="sm" onPress={() => void copy()}>
              {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy'}
            </Button>

            {/* Distinct from "Copy", which takes the TEXT. Editors manage who
                can open the prompt here; a viewer can only copy a public link
                that someone has already turned on. */}
            {canEdit ? (
              <Button variant="secondary" size="sm" onPress={() => setSharingOpen(true)}>
                <Share2 className="size-4" aria-hidden />
                Share
                <AccessCount prompt={prompt} />
              </Button>
            ) : (
              prompt.shareId && (
                <Button variant="secondary" size="sm" onPress={() => void copyLink()}>
                  {linkCopied ? (
                    <Check className="size-4 text-success" aria-hidden />
                  ) : (
                    <Link2 className="size-4" aria-hidden />
                  )}
                  {linkCopied ? 'Link copied' : 'Copy link'}
                </Button>
              )
            )}

            {canEdit && (
              <Dropdown>
                <Button variant="ghost" size="sm" isIconOnly aria-label="Prompt actions">
                  <MoreHorizontal className="size-4" aria-hidden />
                </Button>
                <Dropdown.Popover placement="bottom end">
                  <Dropdown.Menu
                    onAction={key => {
                      if (key === 'edit') setEditingMeta(true);
                      if (key === 'archive') void toggleArchive();
                      if (key === 'delete') setConfirmDelete(true);
                    }}
                  >
                    <Dropdown.Item id="edit" textValue="Edit details">
                      <Pencil className="size-4" aria-hidden />
                      <Label>Edit details</Label>
                    </Dropdown.Item>
                    <Dropdown.Item id="archive" textValue={prompt.isArchived ? 'Restore' : 'Archive'}>
                      {prompt.isArchived ? (
                        <ArchiveRestore className="size-4" aria-hidden />
                      ) : (
                        <Archive className="size-4" aria-hidden />
                      )}
                      <Label>{prompt.isArchived ? 'Restore' : 'Archive'}</Label>
                    </Dropdown.Item>
                    {isAdmin && (
                      <Dropdown.Item id="delete" textValue="Delete permanently" variant="danger">
                        <Trash2 className="size-4" aria-hidden />
                        <Label>Delete permanently</Label>
                      </Dropdown.Item>
                    )}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            )}
          </div>
        </div>

        {prompt.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {prompt.tags.map(tag => (
              <li key={tag}>
                <Chip size="sm">{tag}</Chip>
              </li>
            ))}
          </ul>
        )}

        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
          <div className="flex gap-1.5">
            <dt>Created</dt>
            <dd className="text-foreground">
              {absoluteDateTime(prompt.createdTime)} by {resolveUserName(prompt.createdBy, names)}
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt>Updated</dt>
            <dd className="text-foreground">
              {relativeTime(prompt.lastUpdatedTime)} by {resolveUserName(prompt.lastUpdatedBy, names)}
            </dd>
          </div>
        </dl>
      </div>

      {/* ── Version rail ───────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-separator px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={!older}
              onPress={() => older && goToVersion(older.version)}
              aria-label="Older version"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <span className="min-w-16 text-center text-xs font-semibold tabular-nums">
              {viewing ? `v${viewing}` : '—'}
              <span className="font-normal text-muted">{versions ? ` of ${versions.length}` : ''}</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={!newer}
              onPress={() => newer && goToVersion(newer.version)}
              aria-label="Newer version"
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>

          {isLatest ? (
            <Chip size="sm">Latest</Chip>
          ) : (
            <Button variant="ghost" size="sm" onPress={() => versions && goToVersion(versions[0].version)}>
              Jump to latest
            </Button>
          )}

          <span className="text-xs text-muted">
            {current?.basedOn != null ? `Edited from v${current.basedOn}` : 'First version'}
          </span>

          {/* The editor portals its formatting toolbar in here. A state ref: the
              editor needs a re-render once the node exists. */}
          <div ref={setToolbarHost} className="flex items-center" />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-muted">{wordCount(draftText)} words</span>
          {basis && (
            <>
              {/* `aria-disabled`, not disabled: the reason it is unavailable is
                  attached to the control, so it has to stay focusable. */}
              <ToggleButton
                size="sm"
                variant="ghost"
                isSelected={showDiff}
                onChange={next => !dirty && setShowDiff(next)}
                aria-disabled={dirty || undefined}
                aria-describedby={dirty ? 'diff-unavailable' : undefined}
                className={dirty ? 'text-muted' : undefined}
              >
                <GitCompare className="size-4" aria-hidden />
                {showDiff ? 'Hide changes' : 'Show changes'}
              </ToggleButton>
              {dirty && (
                <span id="diff-unavailable" className="sr-only">
                  Unavailable while you have unsaved edits. Save or revert them to compare versions.
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Body ───────────────────────────────────────────────────────── */}
      <Drawer.Body className="m-0 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 text-foreground">
        {/* The version's own note, above the text it explains. */}
        {noteOnScreen && !showDiff && (
          <section
            aria-label={`Edit note for version ${current?.version}`}
            className="flex shrink-0 gap-2.5 rounded-xl bg-default px-3.5 py-3"
          >
            <NotebookPen className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-xs font-medium text-muted">Edit note · v{current?.version}</p>
              <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed">
                {noteOnScreen}
              </p>
            </div>
          </section>
        )}

        {versions === null ? (
          <Skeleton className="h-96 rounded-xl" />
        ) : showDiff && basis && current ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted">
                Comparing <span className="tabular-nums text-foreground">v{basis.version}</span> →{' '}
                <span className="tabular-nums text-foreground">v{current.version}</span>
              </p>
              <DiffLegend />
            </div>
            <div className="rounded-xl border border-separator">
              <DiffView before={basis.text} after={current.text} />
            </div>
          </div>
        ) : (
          current && (
            <RichPromptEditor
              id="prompt-body"
              ref={editorRef}
              ariaLabel={`Prompt text, version ${current.version}`}
              initialHtml={promptBodyHtml(current.text, current.textHtml)}
              onChange={handleEditorChange}
              toolbarHost={toolbarHost}
              readOnly={!canEdit}
              bodyClassName="min-h-[45vh]"
            />
          )
        )}
      </Drawer.Body>

      {/* The save bar mounts silently and shifts the editor, so the fact that
          the document went dirty is announced from a region that is always
          mounted. */}
      <p aria-live="polite" className="sr-only">
        {unsaved ? 'Unsaved changes. A save bar is available below the prompt text.' : ''}
      </p>

      {/* ── Save bar, only while there is something to save ──────────── */}
      {unsaved && (
        <div className="flex flex-col gap-2 border-t border-separator px-5 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="flex items-center gap-2 text-xs">
              <span className="inline-block size-2 rounded-full bg-warning" aria-hidden />
              Unsaved changes
              <span className="text-muted">{dirty ? '— the prompt text' : '— the edit note'}</span>
            </p>
            <span className="text-xs tabular-nums text-muted">
              {editNote.length}/{MAX_EDIT_NOTE_LENGTH}
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <TextField
              className="min-w-64 flex-1"
              value={editNote}
              onChange={value => setEditNote(value.slice(0, MAX_EDIT_NOTE_LENGTH))}
            >
              <Label>
                Edit note (optional)
                {/* Which version's note is in the box: it opens pre-filled. */}
                {noteOnScreen && <span className="font-normal text-muted"> — revising v{current?.version}’s note</span>}
              </Label>
              <TextArea rows={2} placeholder="What changed, and why?" className="resize-y" />
            </TextField>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="tertiary"
                size="sm"
                onPress={() => {
                  if (!current || saving) return;
                  switchTo(current.version);
                  editorRef.current?.focus();
                }}
              >
                <RotateCcw className="size-4" aria-hidden />
                Revert
              </Button>
              {/* Two ways to keep the edit, and they are different acts: one
                  corrects the history, the other adds to it. */}
              <Button
                variant={dirty ? 'secondary' : 'primary'}
                size="sm"
                onPress={() => void handleSaveCurrent()}
                isPending={savingKind === 'current'}
              >
                <Save className="size-4" aria-hidden />
                {savingKind === 'current' ? 'Saving…' : `Save to v${current?.version}`}
              </Button>
              {/* Absent, not disabled, when only the note changed: the server
                  will not cut a version of identical text. */}
              {dirty && (
                <Button variant="primary" size="sm" onPress={() => void handleSave()} isPending={savingKind === 'new'}>
                  {savingKind === 'new' ? 'Saving…' : `Save as v${(versions?.[0]?.version ?? prompt.version) + 1}`}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <EditMetaDialog prompt={prompt} open={editingMeta} onOpenChange={setEditingMeta} />
      {/* Mounted only while open: it holds the staff directory and a picker, and
          this body re-renders on every keystroke in the editor. */}
      {canEdit && sharingOpen && (
        <SharePromptDialog prompt={prompt} open onOpenChange={setSharingOpen} onLostAccess={forceClose} />
      )}

      <Confirm
        open={pendingVersion !== null}
        onCancel={() => setPendingVersion(null)}
        title="Discard your unsaved changes?"
        body={`You’ve edited v${current?.version} without saving. Moving to another version will lose those edits — save first to keep them as a new version.`}
        cancelLabel="Keep editing"
        confirmLabel="Discard and switch"
        onConfirm={() => {
          if (pendingVersion !== null) switchTo(pendingVersion);
          setPendingVersion(null);
        }}
      />
      <Confirm
        open={pendingClose}
        onCancel={() => setPendingClose(false)}
        title="Close without saving?"
        body={`You’ve edited v${current?.version} without saving. Closing this prompt will lose those edits — save first to keep them as a new version.`}
        cancelLabel="Keep editing"
        confirmLabel="Discard and close"
        onConfirm={() => {
          setPendingClose(false);
          forceClose();
        }}
      />
      <Confirm
        open={confirmDelete}
        onCancel={() => setConfirmDelete(false)}
        title={`Delete “${prompt.title}” permanently?`}
        body={`This removes the prompt and all ${versions?.length ?? prompt.versionCount} of its versions. Archiving hides it from the library and can be undone; this cannot.`}
        cancelLabel="Cancel"
        confirmLabel="Delete permanently"
        onConfirm={() => {
          setConfirmDelete(false);
          void destroy();
        }}
      />
    </>
  );
}

function Confirm({
  open,
  title,
  body,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Backdrop isOpen={open} onOpenChange={next => !next && onCancel()}>
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status="danger" />
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>{body}</AlertDialog.Body>
          <AlertDialog.Footer>
            <Button variant="tertiary" onPress={onCancel}>
              {cancelLabel}
            </Button>
            <Button variant="danger" onPress={onConfirm}>
              {confirmLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
