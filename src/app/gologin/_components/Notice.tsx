'use client';

import { Button } from '@heroui/react';
import { PageEmptyState } from '@/components/states/PageEmptyState';

/**
 * The window's one full-screen message, for a state it cannot fix from inside
 * itself. Usually the remedy is a person, so `action` is only for what a press
 * can really change: a failed check, or a token that has to be replaced.
 */
export default function Notice({ title, body, action }: {
  title: string;
  body: string;
  action?: { label: string; onClick: () => void; variant?: 'primary' | 'secondary' };
}) {
  return (
    <main className="flex h-full w-full items-center justify-center bg-background">
      <h1 className="sr-only">GoLogin</h1>
      <PageEmptyState
        title={title}
        description={body}
        action={action && (
          <Button variant={action.variant ?? 'secondary'} onPress={action.onClick}>{action.label}</Button>
        )}
      />
    </main>
  );
}
