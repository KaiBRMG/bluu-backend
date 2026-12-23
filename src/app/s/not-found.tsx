import { Unlink } from 'lucide-react';
import { NoticePage } from '@/components/public/NoticePage';

/**
 * What a recipient sees when a shared link does not resolve.
 *
 * Previously this fell through to Next's built-in 404: an unstyled page on a
 * domain the reader very likely does not recognise, with no indication that
 * they had been sent something, by whom, or what to do next. The recipient's
 * reasonable conclusion was that the sender had mistyped the URL.
 *
 * ## It says one thing for every refusal, on purpose
 *
 * Unknown token, deleted snip, expired snip, an upload that never finished —
 * `getPublicSnip` returns null for all four and this page cannot tell them
 * apart. That is deliberate and must stay: distinguishing them would let a
 * stranger probe which tokens once existed. So the copy names the *outcome*
 * ("no longer available") rather than a cause, which is also the only thing
 * honest here — for an expired link "it expired" would be true, and for a
 * mistyped one it would be a lie.
 *
 * ## The status code
 *
 * `notFound()` is called from inside the page's `<Suspense>` boundary, after
 * the shell has already been flushed, so the HTTP status on the response is
 * **200 rather than 404**. That is a property of the streaming split the page
 * is required to use under Cache Components (uncached reads must sit inside a
 * boundary), not something this file can correct. It matters only to machines
 * — link checkers, uptime monitors and unfurlers read a dead link as healthy —
 * and the page is `noindex`, so nothing is being served into search. Changing
 * it means moving the Firestore read out of the boundary, which trades a
 * documented constraint for a status code and should be decided on purpose.
 */
export default function SharedSnipNotFound() {
  return (
    <NoticePage icon={<Unlink />} title="This link is no longer available" footer="Shared from Bluu Rock MGMT.">
      Shared captures are deleted automatically after a set time, and the person who sent this one can also remove it at
      any point. Ask whoever sent it to share a new link.
    </NoticePage>
  );
}
