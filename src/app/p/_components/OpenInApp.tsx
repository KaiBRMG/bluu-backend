'use client';

import { useState } from 'react';
import { buttonVariants } from '@heroui/react';
import { promptDeepLink } from '@/lib/promptShareUrl';
import type { PromptLibraryId } from '@/lib/promptLibraries';

/**
 * "Open in Bluu Backend" — the hand-off from the public page back into the app.
 *
 * Shown to **everyone**, unconditionally. There is no reliable way to know from
 * a cold browser whether the visitor has the desktop app, and gating the button
 * on a guess is worse than a click that does nothing: a staff member on a
 * browser we do not recognise would be left with no route into the app at all.
 *
 * ## The note
 *
 * The dialog a browser shows for an unhandled `bluu://` URL is the OS's, not
 * ours — Chrome's "Open Bluu Backend?" and Windows' "You'll need a new app to
 * open this link" are both outside the page and **cannot be styled, worded or
 * suppressed**. What we can control is what the visitor reads when they come
 * back to the tab, so the explanation is revealed by the click rather than
 * standing permanently above it.
 *
 * Revealed on click rather than on a failure heuristic on purpose. Detecting
 * "nothing happened" means racing blur/visibility against a system dialog that
 * behaves differently per OS and browser, and a false positive would tell a
 * staff member with the app installed that they have no access. Someone the
 * link *did* work for is already in the desktop app and never reads it.
 */
export function OpenInApp({ promptId, library }: { promptId: string; library: PromptLibraryId }) {
  const [attempted, setAttempted] = useState(false);

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <a
        href={promptDeepLink(promptId, library)}
        onClick={() => setAttempted(true)}
        className={buttonVariants({ size: 'sm' })}
      >
        {/* The app icon, not the wordmark — it is an opaque near-square tile, so
            it gets the same slight rounding the OS gives it rather than sitting
            as a hard-cornered block inside the button. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo/bluu-logo.webp"
          alt=""
          aria-hidden
          width={256}
          height={256}
          className="size-4 rounded-sm"
        />
        Open in Bluu Backend
      </a>

      {/* `aria-live` so the explanation is announced when it appears — it is the
          answer to an action the user just took, not decoration. */}
      <p aria-live="polite" className="max-w-64 text-xs text-muted sm:text-right">
        {attempted
          ? 'Nothing opened? Bluu Backend is an internal tool for Bluu Rock members only.'
          : ''}
      </p>
    </div>
  );
}
