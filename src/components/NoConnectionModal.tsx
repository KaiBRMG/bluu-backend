'use client';

import { WifiOff } from 'lucide-react';
import { Spinner } from '@heroui/react';
import { BlockingDialog } from '@/components/BlockingDialog';

export default function NoConnectionModal() {
  return (
    // Above --z-banner and the v2 gate's black window: nothing works until this clears.
    <BlockingDialog className="z-[100020]" status="warning" icon={WifiOff} title="No internet connection">
      <p>You are offline. Check your connection to carry on.</p>
      <p role="status" className="flex items-center gap-2 text-muted">
        <Spinner size="sm" color="current" />
        Trying to reconnect…
      </p>
    </BlockingDialog>
  );
}
