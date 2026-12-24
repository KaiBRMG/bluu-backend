import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { chipVariants, skeletonVariants } from '@heroui/styles';
import { BrandLogo } from '@/components/public/BrandLogo';
import { getSharedPrompt } from '@/lib/services/promptLibraryService';
import { promptBodyHtml } from '@/lib/promptHtml';
import { OpenInApp } from '../_components/OpenInApp';
import { SharedPromptBody } from '../_components/SharedPromptBody';
import { ShareMark } from '../_components/ShareMark';

/**
 * The public read-only view of a shared prompt.
 *
 * A server component that calls the service directly rather than fetching its
 * own API route — there is no second consumer, and a public HTTP endpoint
 * returning prompt text is one more thing to rate limit and abuse. The share
 * token in the path is the access control; everything the visitor can ever see
 * is what `getSharedPrompt` chooses to project (no uids, no author names, no
 * edit notes, no version history).
 *
 * Rendered fresh on every request — a prompt whose share was revoked, or which
 * was archived, must stop resolving immediately rather than after a cache TTL.
 * That needs no route-segment config: this project runs with Cache Components,
 * where a segment is uncached unless it opts in with `"use cache"`. Do not add
 * one here (`export const dynamic` is rejected outright under that flag), and
 * do not mark this page or `getSharedPrompt` cacheable.
 *
 * The split below is required by that same flag, not stylistic: uncached data
 * must be read INSIDE a `<Suspense>` boundary, so the shell renders immediately
 * and only the prompt itself streams in. Both `params` and the Firestore read
 * therefore live in `SharedPromptContent`, never in the default export.
 *
 * **One boundary, not two.** The header carries the "Open in Bluu Backend"
 * button, which needs the prompt id — putting it in its own boundary would mean
 * resolving the same share token twice.
 */
export default function SharedPromptPage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<SharedPromptSkeleton />}>
        <SharedPromptContent params={params} />
      </Suspense>

      <footer className="mt-auto pt-4 text-xs text-muted">
        Shared from the Bluu Rock MGMT prompt library.
      </footer>
    </main>
  );
}

const chip = chipVariants({ size: 'sm' });

async function SharedPromptContent({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const prompt = await getSharedPrompt(shareId);

  // One 404 for every refusal — unknown token, deleted prompt, archived prompt,
  // revoked link. Distinguishing them would tell a stranger which tokens once
  // existed.
  if (!prompt) notFound();

  const updated = new Date(prompt.lastUpdatedTime);

  return (
    <>
      {/* `items-start`, not `items-center`: the right column is two stacked
          elements, and centring would drag the logo down to meet them. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <BrandLogo />

        {/* The hand-off into the app sits under the label framing this page as
            read-only — the one thing a recipient can act on, in the corner an
            action is looked for, rather than trailing the prompt body. */}
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <span className={chip.base()}><span className={chip.label()}>Shared prompt · read only</span></span>
          <OpenInApp promptId={prompt.promptId} library={prompt.library} />
        </div>
      </div>

      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold text-balance [overflow-wrap:anywhere]">{prompt.title}</h1>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {prompt.category && <span className="text-foreground">{prompt.category}</span>}
          {prompt.category && prompt.models.length > 0 && <span aria-hidden>·</span>}
          {prompt.models.length > 0 && (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              {prompt.models.map(model => (
                <span key={model.id} className="inline-flex items-center gap-1 text-foreground">
                  <ShareMark model={model} size={14} />
                  {model.name}
                </span>
              ))}
            </span>
          )}
          <span aria-hidden>·</span>
          <span className="tabular-nums">v{prompt.version}</span>
          <span aria-hidden>·</span>
          {/* A fixed, locale-independent format. This renders on the server and
              hydrates on the client, and `toLocaleDateString` would disagree
              between the two whenever their locales differ. */}
          <span className="tabular-nums">Updated {updated.toISOString().slice(0, 10)}</span>
        </div>

        {prompt.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {prompt.tags.map(tag => (
              <li
                key={tag}
                className={chip.base()}
              >
                <span className={chip.label()}>{tag}</span>
              </li>
            ))}
          </ul>
        )}
      </header>

      {prompt.image && (
        // The URL is signed for minutes, so nothing may cache or optimise it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={prompt.image.url}
          width={prompt.image.width}
          height={prompt.image.height}
          alt={`Image for ${prompt.title}`}
          className="h-auto max-h-[70vh] w-full rounded-3xl bg-surface object-contain"
        />
      )}

      <SharedPromptBody html={promptBodyHtml(prompt.text, prompt.textHtml)} text={prompt.text} />
    </>
  );
}

/** Holds the page's shape while the prompt streams in, so the footer does not
 *  jump once it arrives. */
function SharedPromptSkeleton() {
  const bar = skeletonVariants().base();
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading">
      <div className="flex items-start justify-between gap-4">
        <div className={`${bar} h-10 w-16 rounded-xl`} />
        <div className={`${bar} h-8 w-48 rounded-full`} />
      </div>
      <div className="flex flex-col gap-3">
        <div className={`${bar} h-8 w-2/3 rounded-xl`} />
        <div className={`${bar} h-4 w-1/3 rounded-lg`} />
      </div>
      <div className={`${bar} h-64 rounded-3xl`} />
    </div>
  );
}
