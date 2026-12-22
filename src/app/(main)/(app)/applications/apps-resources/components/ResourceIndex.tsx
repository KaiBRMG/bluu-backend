'use client';

import { useMemo, useState } from 'react';
import {
  EyeOff, FileText, Globe, Link as LinkIcon, MoreHorizontal, Pin,
} from 'lucide-react';
import { AlertDialog, Avatar, Button, Chip, Dropdown, Label, Tooltip, toast } from '@heroui/react';
import { cn } from '@/lib/utils';
import { copyText } from '@/lib/copyText';
import { isUnlisted } from '@/lib/resourceAccess';
import type { ResourceDocument } from '@/types/resource';

/**
 * The resources index.
 *
 * Resources is a **link directory**: the task is "find the one I need and open
 * it", not "audit a database". So the list is built as an index:
 *
 *  - **Pinned first, then A–Z, with letter sections.** A known name is found by
 *    position, and pinning promotes a row into the Pinned section at the top
 *    instead of lighting an icon in a column.
 *  - **One row, one target.** The whole row is the link. It is a plain anchor
 *    with `target="_blank"`, so it opens outside the app rather than going
 *    through the client router.
 *  - **The host, not the URL.** `docs.google.com` is the fact a reader wants.
 *  - **Actions on hover and on focus.** Pin, copy and manage sit on the row's
 *    right edge, shown on `:hover` *and* `:focus-within` (without the second
 *    they are keyboard-unreachable). They are siblings of the link, not inside
 *    it, so pressing one never opens the resource.
 *
 * Colour carries meaning only: types are default chips, the pin is the accent,
 * and Unlisted is muted text plus an `EyeOff` icon.
 */

/** Rows whose name starts with anything non-alphabetic collect under this. */
const OTHER_LETTER = '#';

function initialLetter(name: string): string {
  const ch = (name.trim()[0] ?? '').toUpperCase();
  return ch >= 'A' && ch <= 'Z' ? ch : OTHER_LETTER;
}

/** The host is the useful half of a link; the path is noise in a list. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

// One formatter for every row — `toLocaleDateString` with options builds a new
// one per call. Same locale and options, so the same text.
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return dateFormat.format(d);
}

/** Through the main process first, so it lands even when the window is not focused. */
async function copyUrl(url: string) {
  if (await copyText(url)) toast.success('Link copied');
  else toast.danger('Could not copy link');
}

/**
 * The leading glyph. An emoji renders as itself; a migrated image icon goes
 * through `Avatar` (never a raw `<img>` — rule 7). With no icon the slot still
 * carries the *kind* of row: a globe for a link, a page for a reference.
 */
function ResourceGlyph({
  icon,
  name,
  isLink,
}: {
  icon: ResourceDocument['icon'];
  name: string;
  isLink: boolean;
}) {
  if (icon?.type === 'emoji') {
    return <span className="text-base leading-none">{icon.value}</span>;
  }
  if (icon?.type === 'url') {
    return (
      <Avatar className="size-5 rounded-md">
        <Avatar.Image src={icon.value} alt="" className="object-cover" />
        <Avatar.Fallback className="rounded-md text-[10px]">
          {(name.trim()[0] ?? '?').toUpperCase()}
        </Avatar.Fallback>
      </Avatar>
    );
  }
  const Icon = isLink ? Globe : FileText;
  return <Icon className="size-4 text-muted" aria-hidden />;
}

function MetaDot() {
  return <span aria-hidden>·</span>;
}

/** An icon button with a tooltip naming it. */
function RowAction({
  label,
  tooltip,
  onPress,
  pressed,
  children,
}: {
  label: string;
  tooltip: string;
  onPress: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    // The Button is the trigger itself. Wrapping it in `Tooltip.Trigger` adds a
    // second focusable element around it — two tab stops for one action.
    <Tooltip>
      <Button
        variant="ghost"
        size="sm"
        isIconOnly
        aria-label={label}
        aria-pressed={pressed}
        onPress={onPress}
      >
        {children}
      </Button>
      <Tooltip.Content placement="top">{tooltip}</Tooltip.Content>
    </Tooltip>
  );
}

function ResourceRow({
  resource,
  groupLabel,
  canManage,
  editable,
  pinned,
  showPinMark,
  onTogglePin,
  onEdit,
  onRequestDelete,
}: {
  resource: ResourceDocument;
  groupLabel: (id: string) => string;
  canManage: boolean;
  editable: boolean;
  pinned: boolean;
  /** True only when the Pinned section is not carrying that state (i.e. searching). */
  showPinMark: boolean;
  onTogglePin: (id: string) => void;
  onEdit: (resource: ResourceDocument) => void;
  onRequestDelete: (resource: ResourceDocument) => void;
}) {
  const url = resource.url ?? resource.notionPageUrl;
  const host = url ? hostOf(url) : null;
  const unlisted = isUnlisted(resource);
  const name = resource.name || 'Untitled';
  const date = formatDate(resource.lastEditedTime);

  const body = (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center">
        <ResourceGlyph icon={resource.icon} name={name} isLink={!!resource.url} />
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn('truncate text-sm font-medium', unlisted ? 'text-muted' : 'text-foreground')}>
            {name}
          </span>
          {/* While a search is running the Pinned section is suppressed, so the
              pin needs to say so on the row itself. Grouped, the section says it. */}
          {showPinMark && pinned && (
            <Pin className="size-3 shrink-0 fill-current text-accent" aria-label="Pinned" />
          )}
          {unlisted && (
            <EyeOff
              className="size-3.5 shrink-0 text-muted"
              aria-label="Unlisted — hidden from everyone who cannot manage it"
            />
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          {host ? <span className="truncate font-mono">{host}</span> : <span className="truncate">No link</span>}
          {resource.groups.length > 0 && (
            <>
              <MetaDot />
              <span className="truncate">{resource.groups.map(groupLabel).join(', ')}</span>
            </>
          )}
          {date && (
            <>
              <MetaDot />
              <span className="shrink-0 tabular-nums">{date}</span>
            </>
          )}
        </span>
      </span>

      {/* The type chips and the action cluster share the row's right edge and
          crossfade: chips at rest, actions on hover / focus. `min-w` holds the
          cluster's width so a long name on a chip-less row can't run under it. */}
      <span
        className={cn(
          'ml-auto hidden shrink-0 items-center justify-end gap-1 transition-opacity motion-reduce:transition-none sm:flex',
          'group-hover:opacity-0 group-focus-within:opacity-0',
          canManage ? 'min-w-28' : 'min-w-20',
        )}
      >
        {resource.types.map(t => (
          <Chip key={t} size="sm" variant="soft">
            {t}
          </Chip>
        ))}
      </span>
    </>
  );

  const rowClass = cn(
    'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none',
    'focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset',
  );

  return (
    <li className="group relative rounded-xl transition-colors hover:bg-fill-hover focus-within:bg-fill-hover motion-reduce:transition-none">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" title={url} className={rowClass}>
          {body}
        </a>
      ) : (
        <div className={cn(rowClass, 'cursor-default')}>{body}</div>
      )}

      <div
        className={cn(
          'absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5',
          'opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none',
        )}
      >
        <RowAction
          label={pinned ? `Unpin ${name}` : `Pin ${name}`}
          tooltip={pinned ? 'Unpin' : 'Pin to home'}
          pressed={pinned}
          onPress={() => onTogglePin(resource.id)}
        >
          <Pin className={cn('size-4', pinned && 'fill-current text-accent')} />
        </RowAction>

        {url && (
          <RowAction label={`Copy link to ${name}`} tooltip="Copy link" onPress={() => copyUrl(url)}>
            <LinkIcon className="size-4" />
          </RowAction>
        )}

        {/* A spacer rather than nothing for a row outside this manager's write
            scope, so the action lane stays one column wide. */}
        {canManage && (
          editable ? (
            <Dropdown>
              <Button variant="ghost" size="sm" isIconOnly aria-label={`Options for ${name}`}>
                <MoreHorizontal className="size-4" />
              </Button>
              <Dropdown.Popover placement="bottom end">
                <Dropdown.Menu
                  aria-label={`Options for ${name}`}
                  onAction={key => {
                    if (key === 'edit') onEdit(resource);
                    if (key === 'delete') onRequestDelete(resource);
                  }}
                >
                  <Dropdown.Item id="edit" textValue="Edit">
                    <Label>Edit</Label>
                  </Dropdown.Item>
                  <Dropdown.Item id="delete" textValue="Delete" variant="danger">
                    <Label>Delete</Label>
                  </Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
          ) : (
            <span className="size-8" aria-hidden />
          )
        )}
      </div>
    </li>
  );
}

function SectionHeading({ label, count, first }: { label: string; count: number; first: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 px-2.5 pb-1', first ? 'pt-0' : 'pt-5')}>
      <h2 className="font-mono text-xs font-semibold uppercase text-muted">{label}</h2>
      <span className="h-px flex-1 bg-separator" aria-hidden />
      <span className="text-xs tabular-nums text-muted">{count}</span>
    </div>
  );
}

interface IndexSection {
  key: string;
  label: string;
  items: ResourceDocument[];
}

export function ResourceIndex({
  resources,
  grouped,
  groupLabel,
  canManage,
  canEdit,
  isPinned,
  onTogglePin,
  onEdit,
  onDelete,
}: {
  /** Already filtered, sorted (pinned first, then A–Z) and windowed. */
  resources: ResourceDocument[];
  /** False while a search is running — letter sections over three hits are noise. */
  grouped: boolean;
  groupLabel: (id: string) => string;
  canManage: boolean;
  canEdit: (resource: ResourceDocument) => boolean;
  isPinned: (id: string) => boolean;
  onTogglePin: (id: string) => void;
  onEdit: (resource: ResourceDocument) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [pendingDelete, setPendingDelete] = useState<ResourceDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sections: IndexSection[] = useMemo(() => {
    if (!grouped) return [{ key: '_all', label: '', items: resources }];
    const out: IndexSection[] = [];
    for (const r of resources) {
      const key = isPinned(r.id) ? '_pinned' : initialLetter(r.name || 'Untitled');
      const label = key === '_pinned' ? 'Pinned' : key;
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push(r);
      else out.push({ key, label, items: [r] });
    }
    return out;
  }, [resources, grouped, isPinned]);

  // The dialog stays open through the request and closes only on success, so
  // a failure leaves the user looking at what they were deleting.
  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDelete(pendingDelete.id);
      toast.success('Resource deleted');
      setPendingDelete(null);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to delete resource');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="flex flex-col">
        {sections.map((section, i) => (
          <section key={section.key} aria-label={section.label || 'Results'}>
            {section.label && (
              <SectionHeading label={section.label} count={section.items.length} first={i === 0} />
            )}
            <ul className="flex flex-col">
              {section.items.map(r => (
                <ResourceRow
                  key={r.id}
                  resource={r}
                  groupLabel={groupLabel}
                  canManage={canManage}
                  editable={canEdit(r)}
                  pinned={isPinned(r.id)}
                  showPinMark={!grouped}
                  onTogglePin={onTogglePin}
                  onEdit={onEdit}
                  onRequestDelete={setPendingDelete}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <AlertDialog>
        <AlertDialog.Backdrop
          isOpen={!!pendingDelete}
          onOpenChange={o => { if (!o && !deleting) setPendingDelete(null); }}
        >
          <AlertDialog.Container size="sm">
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Icon status="danger" />
                <AlertDialog.Heading>Delete resource?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                This permanently removes <span className="font-medium text-foreground">{pendingDelete?.name}</span> from
                the resources collection. This action cannot be undone.
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" onPress={() => setPendingDelete(null)} isDisabled={deleting}>
                  Cancel
                </Button>
                <Button variant="danger" onPress={confirmDelete} isDisabled={deleting} isPending={deleting}>
                  {deleting ? 'Deleting…' : 'Delete'}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  );
}
