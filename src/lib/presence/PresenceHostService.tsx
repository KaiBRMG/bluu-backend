'use client';

import { useEffect } from 'react';
import { installHostBridge } from '@/lib/services/hostBridge';
import type { HostServiceProps } from '@/lib/services/hostServices';
import { useHostClaim } from '@/lib/services/useHostClaim';
import { Reporters } from './MachineReporters';

/** Presence, app version and timezone, once per machine instead of once per tab. */
export default function PresenceHostService({ host, generation }: HostServiceProps) {
  useEffect(() => { installHostBridge(host); }, [host]);
  const claimed = useHostClaim({ host, generation }, 'presence', 1);
  return claimed ? <Reporters /> : null;
}
