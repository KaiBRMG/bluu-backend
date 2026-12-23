'use client';

import { useAuth } from '@/components/AuthProvider';
import AppVersionReporter from '@/components/AppVersionReporter';
import PresenceReporter from '@/components/PresenceReporter';
import TimezoneReporter from '@/components/TimezoneReporter';
import { useServiceOwner } from '@/lib/services/useServiceOwner';

/** What is reported once per machine, wherever the `presence` service runs. */
export function Reporters() {
  return (
    <>
      <AppVersionReporter />
      <PresenceReporter />
      <TimezoneReporter />
    </>
  );
}

/**
 * The page's side of the `presence` service: reports from here unless the
 * desktop shell's host already does. A satellite window reports presence only,
 * as it always has.
 */
export default function MachineReporters({ satellite = false }: { satellite?: boolean }) {
  const { user } = useAuth();
  const owner = useServiceOwner('presence', user?.uid ?? null, 'Online status', { satellite });
  if (owner !== 'page') return null;
  return satellite ? <PresenceReporter /> : <Reporters />;
}
