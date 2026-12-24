'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { RotateCw, TriangleAlert } from 'lucide-react';
import { Button } from '@heroui/react';
import { NoticePage } from './NoticePage';

/**
 * The error boundary of a shared link (`/p`, `/s`). A failed read is not a dead
 * link, so it says the link may still be good and offers another go. It reloads
 * rather than resetting: the content is read on the server.
 */
export function SharedLinkError({ error, area }: { error: Error & { digest?: string }; area: string }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { area } });
  }, [error, area]);

  return (
    <NoticePage
      icon={<TriangleAlert />}
      title="This page did not load"
      action={<Button size="lg" fullWidth onPress={() => window.location.reload()}><RotateCw aria-hidden />Try again</Button>}
    >
      Something on our side stopped it. The link itself may still be fine, so try again in a moment.
    </NoticePage>
  );
}
