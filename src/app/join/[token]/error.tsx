'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { Button } from '@heroui/react';
import { NoticePage } from '@/components/public/NoticePage';

/**
 * Route boundary for the onboarding form. Nothing is lost behind it: every
 * answer is autosaved to the server, and anything not yet acknowledged sits in
 * this browser's pending buffer, which the form re-sends on remount.
 */
export default function JoinError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { area: 'creator-onboarding' } });
  }, [error]);

  return (
    <NoticePage
      icon={<TriangleAlert />}
      title="That didn’t go to plan"
      action={
        <Button size="lg" fullWidth onPress={reset}>
          <RotateCcw className="size-4" aria-hidden />
          Carry on
        </Button>
      }
    >
      Something on our side stopped the page. Your answers are saved — carry on from where you were.
    </NoticePage>
  );
}
