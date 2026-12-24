'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@heroui/react';
import { BlockingDialog } from '@/components/BlockingDialog';

const STALLED_AFTER_MS = 15_000;

/**
 * TEMPORARY (lib/v2Gate.ts). Mounted while the window is black and we do not yet
 * know whether this person must update. Normally about a second, so it shows
 * nothing; a request that hangs must not leave a black window with no way out.
 */
export default function V2GateStalled() {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStalled(true), STALLED_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!stalled) return null;
  return (
    <BlockingDialog
      className="z-[100016]" // above the black window (V2ShellCover)
      title="This is taking longer than usual"
      footer={<Button onPress={() => window.location.reload()}><RefreshCw />Reload</Button>}
    >
      <p>Check your connection, then reload.</p>
    </BlockingDialog>
  );
}
