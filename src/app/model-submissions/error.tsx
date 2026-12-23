'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button } from '@heroui/react';
import { NoticePage } from '@/components/public/NoticePage';

/**
 * Route-level boundary for the public form.
 *
 * Without it, a render crash escaped all the way to `app/global-error.tsx`,
 * which renders an unstyled `NextError` — a stranger part-way through handing us
 * their legal name and photographs was shown a bare "An error occurred", on a
 * page carrying no branding, with no way forward.
 *
 * `reset()` re-renders this segment in place — no document reload — which is
 * precisely why the page keeps its draft in module scope: the applicant comes
 * back to the step and the answers they had. See `page.tsx`.
 */
export default function ModelSubmissionsError({ error, reset }: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Tagged so these separate cleanly from the internal console's noise: this
    // is the unauthenticated public form, and a crash here costs an applicant.
    Sentry.captureException(error, { tags: { area: 'model-submissions' } });
  }, [error]);

  return (
    <NoticePage
      icon={<TriangleAlert />}
      title="That didn’t go to plan"
      action={
        <Button size="lg" fullWidth onPress={reset}>
          <RotateCcw className="size-4" aria-hidden />
          Continue your application
        </Button>
      }
      // No support handle is hard-coded here on purpose: this link is handed out
      // person to person, so whoever sent it is the contact the applicant
      // already has, and a stale address would be worse than none.
      footer="If it keeps happening, reply to whoever sent you this link and we’ll take your application from there. Your information stays confidential either way."
    >
      Something on our side stopped the form. Pick up where you left off — your answers and any
      photos you’ve added are still here.
    </NoticePage>
  );
}
