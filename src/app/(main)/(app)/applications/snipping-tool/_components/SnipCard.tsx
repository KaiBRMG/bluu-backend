'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Link2, Pencil, Play, Trash2, Video } from 'lucide-react';
import { Button, Tooltip } from '@heroui/react';
import { formatSnipBytes, formatSnipDuration, snipExpiryLabel } from '@/lib/snips';
import { cn } from '@/lib/utils';
import type { SnipRow } from '@/types/snips';

export function SnipCard({
  snip,
  timezone,
  onCopy,
  onDelete,
  onEdit,
}: {
  snip: SnipRow;
  /** Resolved by `useViewerTimezone` upstream — never a raw `users` value (rule 9g). */
  timezone: string;
  onCopy: (snip: SnipRow) => void;
  /** Asks for the delete confirmation. The page owns it, like the details
   *  dialog, so one is mounted for the whole grid rather than one per card. */
  onDelete: (snip: SnipRow) => void;
  /** Opens the title/description dialog. */
  onEdit: (snip: SnipRow) => void;
}) {
  const [previewFailed, setPreviewFailed] = useState(false);

  // Date **and** time, in the viewer's zone. A library is mostly same-day rows,
  // so a date alone repeats down the whole grid and distinguishes nothing —
  // which matters more now that the grid pages rather than ending at a screenful.
  const stamp = useMemo(
    () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    [timezone],
  );
  const taken = stamp.format(new Date(snip.createdAt)).replace(',', '');
  const isVideo = snip.kind === 'video';
  const isImported = snip.source === 'import';
  // The title is the row's name when it has one; the timestamp is the fallback,
  // and stays the identifier in every `aria-label` either way so a screen
  // reader's action list cannot end up with three buttons called "Copy the link
  // to Untitled".
  const label = snip.title || `the ${isVideo ? 'recording' : 'snip'} taken ${taken}`;
  // The badge below sits INSIDE the anchor, and an `aria-label` replaces an
  // element's contents for assistive tech rather than adding to them — so the
  // word "Imported" was painted and never announced. The one distinction the
  // badge exists to draw was invisible to exactly the users who cannot see the
  // badge. It goes into the name instead, once, on the control that carries
  // the row's identity.
  const linkLabel = `Open the shared page for ${label}${isImported ? ' (imported)' : ''}`;
  // A recording has a poster unless its upload failed. Either way the grid
  // shows a still and never a `<video>`: 24 media elements in a scrolling grid
  // is 24 pipelines and 24 range-request storms, for cells the user is only
  // scanning. The play affordance says what the row is; the public page plays
  // it.
  // The signed Storage URL when the server sent one — no function in the way —
  // else the stable redirect. On the signed one failing (an app left open for
  // weeks outlives its signature) it switches once to the redirect.
  const [directFailed, setDirectFailed] = useState(false);
  const preview = previewFailed
    ? null
    : snip.directImageUrl && !directFailed
      ? snip.directImageUrl
      : snip.imageUrl;

  return (
    <li className="flex flex-col overflow-hidden rounded-xl bg-surface shadow-surface">
      {/* The preview is the row's identity — a screenshot has no name, so the
          picture is the only thing that tells one from another. `object-contain`
          on a fixed box rather than `cover`: cropping a crop is how a user loses
          the one detail they took the shot for.

          It opens `shareUrl` (the public page), NOT `imageUrl`. `imageUrl` is a
          302 to a signed Storage URL, so navigating to it lands the browser on
          `storage.googleapis.com/...` with the signed credential in the address
          bar and the bar's history. Opening the share page also shows the owner
          exactly what a recipient sees, which is the more useful click. */}
      <a
        href={snip.shareUrl}
        target="_blank"
        rel="noreferrer"
        className="relative flex h-40 items-center justify-center overflow-hidden border-b border-separator bg-default outline-none transition-colors hover:bg-default-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        aria-label={linkLabel}
        title="Open shared page"
      >
        {/* A raw <img>, for the same reason the public page uses one: next/image
            would pull the bytes through Vercel's optimizer (rule 9i), and `src`
            here is a 302 straight to Cloud Storage. */}
        {preview ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={preview}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => {
              if (snip.directImageUrl && !directFailed) setDirectFailed(true);
              else setPreviewFailed(true);
            }}
            className="max-h-full max-w-full object-contain"
          />
        ) : isVideo ? (
          // A recording whose poster never landed. The row is fine and the
          // link works, so this is a quiet stand-in rather than a failure —
          // and it still says what kind of thing the row is, which is the one
          // job the preview had.
          <Video className="size-7 text-muted" aria-hidden />
        ) : (
          // A preview that will not load is worth saying plainly: the link may
          // still be good, and a broken-image glyph reads as a bug in the page
          // rather than as a fact about this row.
          <span className="px-3 text-center text-xs text-muted">Preview unavailable</span>
        )}

        {isImported && (
          // An attribute the row CARRIES, not a state it is in, so it is
          // neutral. It answers the one question a mixed grid raises ("why is
          // there a photo in my screenshots?") and nothing more, which is also
          // why it is absent from the public page: how a file got here is the
          // owner's business.
          <Badge className="left-1.5 top-1.5">Imported</Badge>
        )}

        {isVideo && (
          // Two marks, because each answers a different question at a glance:
          // the play badge says "this one moves", the duration says whether it
          // is worth opening. Both sit on their own scrim so they stay legible
          // over a poster frame of unknown brightness. Without a poster the
          // video glyph already says it moves, so the badge would only sit on
          // top of it.
          <>
            {preview && <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-background/80 text-foreground">
                <Play className="size-4 translate-x-px fill-current" />
              </span>
            </span>}
            {snip.durationMs != null && (
              <Badge className="bottom-1.5 right-1.5 tabular-nums">{formatSnipDuration(snip.durationMs)}</Badge>
            )}
          </>
        )}
      </a>

      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          {/* The title, when there is one, outranks the meta line — a snip that
              has been named is one the user named in order to find it again,
              and a 2026-09-23 · 1280 × 720 line is not what they will scan for. */}
          {snip.title && (
            <p className="truncate text-sm font-medium" title={snip.title}>
              {snip.title}
            </p>
          )}
          <p className="truncate text-xs text-muted">
            <span className="tabular-nums">{taken}</span>
            <span aria-hidden> · </span>
            <span className="tabular-nums">{snip.width} × {snip.height}</span>
            <span aria-hidden> · </span>
            <span className="tabular-nums">{formatSnipBytes(snip.bytes)}</span>
          </p>
          {snip.expiresAt && (
            // Stated rather than implied: a link that will stop working is a
            // fact the person handing it out needs before they hand it out.
            // A duration, not a date — "Deletes in 2 months" answers the
            // question the reader actually has. The exact day is on the
            // `title` and in `dateTime`, which keeps this a real `<time>`.
            <p className="truncate text-xs text-muted">
              <time dateTime={snip.expiresAt} title={snip.expiresAt.slice(0, 10)}>
                {snipExpiryLabel(snip.expiresAt)}
              </time>
            </p>
          )}
        </div>

        {/* Always rendered, never hover-revealed: copying the link is the entire
            reason this page exists, and hiding the primary action until hover
            also hides it from the keyboard. */}
        <div className="flex shrink-0 items-center gap-0.5">
          <CardAction label={`Copy the link to ${label}`} tip="Copy link" onPress={() => onCopy(snip)}>
            <Link2 className="size-4" />
          </CardAction>
          <CardAction label={`Edit the title and description of ${label}`} tip="Edit details" onPress={() => onEdit(snip)}>
            <Pencil className="size-4" />
          </CardAction>
          <CardAction label={`Delete ${label}`} tip="Delete" onPress={() => onDelete(snip)}>
            <Trash2 className="size-4" />
          </CardAction>
        </div>
      </div>
    </li>
  );
}

/** A small label over the preview, on a scrim so it reads over any picture. */
function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute rounded-md bg-background/80 px-1.5 py-0.5 text-xs font-medium text-foreground',
        className,
      )}
    >
      {children}
    </span>
  );
}

function CardAction({
  label,
  tip,
  onPress,
  children,
}: {
  label: string;
  tip: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <Button isIconOnly variant="ghost" size="sm" aria-label={label} onPress={onPress}>
        {children}
      </Button>
      <Tooltip.Content>{tip}</Tooltip.Content>
    </Tooltip>
  );
}
