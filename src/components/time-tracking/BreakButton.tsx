'use client';

import { Coffee } from 'lucide-react';
import { Button, Tooltip } from '@heroui/react';
import { BREAK_BLOCKED_TOOLTIP } from '@/lib/shiftBreakPolicy';

/** Start a break, or say why one cannot be started now. */
export function BreakButton({ blocked, isLoading, onStart }: { blocked: boolean; isLoading: boolean; onStart: () => unknown }) {
  if (blocked) {
    return (
      // A disabled button takes no hover or focus, so the trigger wrapper is what carries the reason.
      <Tooltip>
        <Tooltip.Trigger aria-label={`Break unavailable. ${BREAK_BLOCKED_TOOLTIP}`} className="rounded-full">
          <Button variant="secondary" isDisabled>
            <Coffee aria-hidden className="size-4" />
            Break
          </Button>
        </Tooltip.Trigger>
        <Tooltip.Content placement="top" className="max-w-[16rem]">{BREAK_BLOCKED_TOOLTIP}</Tooltip.Content>
      </Tooltip>
    );
  }
  return (
    <Button variant="secondary" onPress={() => void onStart()} isDisabled={isLoading}>
      <Coffee aria-hidden className="size-4" />
      {isLoading ? 'Starting…' : 'Break'}
    </Button>
  );
}
