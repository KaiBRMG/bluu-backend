'use client';

import { CloudOff } from 'lucide-react';
import { Button } from '@heroui/react';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { TAP } from '../theme';

/**
 * A failed listener. Never let one fall through to the empty state: "you're all
 * caught up" would send a creator away from a deadline nobody knows they missed.
 * `onRetry` subscribes again without reloading the page.
 */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <PageEmptyState
      tone="danger" icon={CloudOff} title={message}
      description="This is a connection problem, not an empty list. Your work is still here."
      className="rounded-3xl bg-surface"
      action={<Button size="lg" variant="secondary" className={TAP} onPress={onRetry}>Try again</Button>}
    />
  );
}
