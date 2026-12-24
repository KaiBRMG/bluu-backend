'use client';

import { Button, Card, Chip, Skeleton, ToggleButton, toast } from '@heroui/react';
import { Check, Globe, Link2, ShieldCheck, Star, Users } from 'lucide-react';
import { Button as PlainButton } from 'react-aria-components';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { useCopied } from '@/hooks/useCopied';
import { promptShareUrl } from '@/lib/promptShareUrl';
import type { PromptDocument } from '@/types/promptLibrary';
import { CopyPromptButton } from './CopyPromptButton';
import { LibraryImage } from './LibraryImage';
import { LlmMarks } from './LlmMark';
import { relativeTime } from './format';

/** Columns follow the width the cards have, not the window's: the sidebar opens and closes. */
const GRID = 'grid grid-cols-1 gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3';

/** The prompt's opening lines: enough for five lines on the widest card, without blank ones. */
function opening(text: string): string {
  return text.slice(0, 600).trim().replace(/\s*\n\s*/g, '\n');
}

/** How a prompt reached this person, when they did not write it. */
function provenance(prompt: PromptDocument, myUid: string) {
  if (prompt.viaAdmin) return { icon: ShieldCheck, short: 'Admin access', full: 'Admin access: not shared with you' };
  if (prompt.createdBy !== myUid && prompt.myRole === 'view') {
    return { icon: Users, short: 'View only', full: 'Shared with you, view only' };
  }
  return null;
}

export function PromptCards({
  prompts,
  myUid,
  withCopyLink,
  onOpen,
}: {
  prompts: PromptDocument[];
  myUid: string;
  /** On while the Public links filter is: each card can copy its link. */
  withCopyLink: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="@container">
      <ul className={GRID}>
        {prompts.map(prompt => (
          <li key={prompt.id} className="min-w-0">
            <PromptCard prompt={prompt} myUid={myUid} withCopyLink={withCopyLink} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PromptCardsSkeleton() {
  const { lib } = usePromptLibrary();
  return (
    <div className="@container" role="status" aria-label="Loading prompts">
      <div className={GRID}>
        {[0, 1, 2, 3, 4, 5].map(i => (
          <Skeleton key={i} className={lib.hasImages ? 'h-96 rounded-3xl' : 'h-60 rounded-3xl'} />
        ))}
      </div>
    </div>
  );
}

function PromptCard({
  prompt,
  myUid,
  withCopyLink,
  onOpen,
}: {
  prompt: PromptDocument;
  myUid: string;
  withCopyLink: boolean;
  onOpen: (id: string) => void;
}) {
  const { lib } = usePromptLibrary();
  const origin = provenance(prompt, myUid);

  return (
    // Half a step lighter on hover: a full step would match Copy's own fill and hide it.
    <Card className="h-full transition-colors duration-100 hover:bg-[color-mix(in_oklab,var(--surface),var(--surface-secondary)_45%)] motion-reduce:transition-none">
      {/* Shown whole, never cropped: a caption at the edge is part of the picture.
          The title right below names it, so it is decoration to a screen reader. */}
      {lib.hasImages && (
        <LibraryImage src={prompt.image?.thumbUrl} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-2xl" />
      )}
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-base font-semibold">
          {/* The title is the button and its ::after covers the card, so the whole
              card opens the prompt while Copy and the star stay siblings of it.
              Not a HeroUI Button: that one is positioned, which would trap the
              ::after inside the title. */}
          <PlainButton
            onPress={() => onOpen(prompt.id)}
            className="line-clamp-2 w-full cursor-pointer text-left outline-none wrap-anywhere after:absolute after:inset-0 after:rounded-3xl data-[focus-visible]:after:ring-2 data-[focus-visible]:after:ring-focus"
          >
            {prompt.title}
          </PlainButton>
        </h3>
        <FavouriteToggle prompt={prompt} />
      </div>

      {!lib.hasImages && (
        <p className="line-clamp-5 whitespace-pre-line text-sm font-normal leading-relaxed wrap-anywhere">
          {opening(prompt.text)}
        </p>
      )}

      <div className="mt-auto flex flex-col gap-3 pt-1">
        <div className="flex min-w-0 items-center gap-3 text-xs text-muted">
          <span className="min-w-0 flex-1 truncate">{prompt.category || 'Uncategorised'}</span>
          {prompt.isArchived && <Chip size="sm">Archived</Chip>}
          {origin && (
            <span className="flex shrink-0 items-center gap-1" title={origin.full}>
              <origin.icon className="size-3.5" aria-hidden />
              {origin.short}
            </span>
          )}
          {prompt.shareId && !prompt.isArchived && (
            <span className="flex shrink-0 items-center gap-1" title="Anyone with the link can read this prompt">
              <Globe className="size-3.5" aria-hidden />
              Public
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <LlmMarks llms={prompt.llmTypes} size={18} max={3} />
          <span className="min-w-0 flex-1 truncate text-xs tabular-nums text-muted">
            {!withCopyLink && `v${prompt.version} · ${relativeTime(prompt.lastUpdatedTime)}`}
          </span>
          {withCopyLink && prompt.shareId && <CopyLink shareId={prompt.shareId} title={prompt.title} />}
          <span className="relative z-1 flex">
            <CopyPromptButton prompt={prompt} />
          </span>
        </div>
      </div>
    </Card>
  );
}

function FavouriteToggle({ prompt }: { prompt: PromptDocument }) {
  const { favourites, setFavourite } = usePromptLibrary();
  const starred = favourites.includes(prompt.id);

  const change = async (next: boolean) => {
    try {
      await setFavourite(prompt.id, next);
    } catch {
      toast.danger(next ? 'Could not add the favourite. Try again.' : 'Could not remove the favourite. Try again.');
    }
  };

  return (
    // The wrapper lifts it over the title's ::after.
    <span className="relative z-1 -me-1.5 -mt-1 flex shrink-0">
      <ToggleButton
        size="sm"
        variant="ghost"
        isIconOnly
        isSelected={starred}
        onChange={next => void change(next)}
        aria-label={`Favourite ${prompt.title}`}
      >
        {/* Filled or outlined, so the state does not rest on colour. */}
        <Star className={starred ? 'size-4 fill-current' : 'size-4 text-muted'} aria-hidden />
      </ToggleButton>
    </span>
  );
}

/** Copies the link that already exists: the token is on the document, so no request is made. */
function CopyLink({ shareId, title }: { shareId: string; title: string }) {
  const [copied, copyShareLink] = useCopied();

  const copy = async () => {
    if (!(await copyShareLink(promptShareUrl(shareId)))) toast.danger('Could not copy to the clipboard');
  };

  return (
    <span className="relative z-1 flex shrink-0">
      <Button
        variant="ghost"
        size="sm"
        aria-label={`${copied ? 'Copied' : 'Copy'} the public link for ${title}`}
        onPress={() => void copy()}
      >
        {copied ? <Check className="size-4 text-success" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
        {copied ? 'Copied' : 'Copy link'}
      </Button>
    </span>
  );
}
