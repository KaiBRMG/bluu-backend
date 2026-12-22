'use client';

import { Alert, Button } from '@heroui/react';

/** A failed load, in place of the content, with the way to try again. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => unknown }) {
  return (
    <Alert status="danger" role="alert">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>This did not load</Alert.Title>
        <Alert.Description>{message}</Alert.Description>
      </Alert.Content>
      <Button size="sm" variant="secondary" onPress={() => void onRetry()}>
        Retry
      </Button>
    </Alert>
  );
}
