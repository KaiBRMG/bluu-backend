'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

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
    <AlertDialog open>
      <AlertDialogContent className="z-[100016]" onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>This is taking longer than usual</AlertDialogTitle>
          <AlertDialogDescription>Check your connection, then reload.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => window.location.reload()}>
            <RefreshCw className="size-4" />Reload
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
