'use client';

import { useEffect } from 'react';
import { RotateCw, TriangleAlert } from 'lucide-react';
import * as Sentry from '@sentry/nextjs';
import { Button } from '@heroui/react';
import { NoticePage } from '@/components/public/NoticePage';

/**
 * Route error boundary. Without it a render crash escapes to the app's global
 * error page, which is unstyled — a candidate mid-task would see a bare
 * "An error occurred". The clock is the server's, so reloading loses nothing.
 */
export default function TrainingError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { area: 'training' } });
  }, [error]);

  return (
    <NoticePage
      icon={<TriangleAlert />}
      title="Something went wrong"
      action={<Button size="lg" onPress={() => window.location.reload()}><RotateCw aria-hidden />Reload</Button>}
    >
      Your time and your uploads are kept on our side. Reload and you will pick up where you were. If a test was
      running, you will be asked to share your screen again, and the clock keeps running until you do.
    </NoticePage>
  );
}
