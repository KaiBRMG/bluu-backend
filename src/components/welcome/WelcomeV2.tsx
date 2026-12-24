'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useBooted } from '@/contexts/BootLoaderContext';
import { useV2Welcome } from '@/hooks/useV2Welcome';
import { getAppInfo } from '@/lib/appVersion';
import { shellTabLimit } from '@/lib/services/shellConfig';
import { WelcomeV2Window } from './WelcomeV2Window';

/**
 * The one-time "Welcome to Bluu Backend v2.0" window. `useV2Welcome` decides who
 * is owed it. It waits for the start-up cover to lift, or its animation would
 * play behind it.
 */
export default function WelcomeV2() {
  const booted = useBooted();
  const { user } = useAuth();
  const { due, dismiss, version } = useV2Welcome();
  const [shell, setShell] = useState<{ isMac: boolean; hasTabs: boolean } | null>(null);

  const uid = user?.uid;
  useEffect(() => {
    if (!due || !uid) return;
    let cancelled = false;
    void Promise.all([getAppInfo(), shellTabLimit(uid)]).then(([{ platform }, maxTabs]) => {
      if (!cancelled) setShell({ isMac: platform === 'darwin', hasTabs: (maxTabs ?? 1) > 1 });
    });
    return () => { cancelled = true; };
  }, [due, uid]);

  if (!shell || !version) return null;
  return <WelcomeV2Window isOpen={due && booted} onClose={dismiss} version={version} {...shell} />;
}
