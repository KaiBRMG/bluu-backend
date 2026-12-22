'use client';

import { Button, type ButtonProps } from '@heroui/react';
import { useTimeTrackingContext } from '@/contexts/TimeTrackingContext';
import { useClockOutGuard } from '@/hooks/useClockOutGuard';

/**
 * The Clock Out button. Every place a user can press Clock Out renders this, not
 * a bare `<Button onPress={stopTracking}>`: it owns the guard (the "you still
 * have outstanding tasks" prompt), its dialog, and the busy label, so a surface
 * cannot wire half of it. See documentation/tasks.md → The clock-out prompt.
 */
export function ClockOutButton({
  size,
  stoppingLabel = 'Stopping…',
}: {
  size?: ButtonProps['size'];
  stoppingLabel?: string;
}) {
  const { isLoading } = useTimeTrackingContext();
  const { requestClockOut, checking, dialog } = useClockOutGuard();
  return (
    <>
      <Button
        variant="danger"
        size={size}
        onPress={() => void requestClockOut()}
        isDisabled={isLoading || checking}
        isPending={isLoading || checking}
      >
        {isLoading ? stoppingLabel : checking ? 'Checking…' : 'Clock Out'}
      </Button>
      {dialog}
    </>
  );
}
