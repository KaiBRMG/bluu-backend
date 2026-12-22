'use client';

/**
 * Runs whatever services the shell asks for, each behind its own error
 * boundary, so one that throws is restarted without touching the others.
 * Supervision (restart limits, ownership) is the shell's: electron/broker.js.
 */

import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import * as Sentry from '@sentry/nextjs';
import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { NetworkStatusProvider } from '@/contexts/NetworkStatusContext';
import { UserDataProvider } from '@/hooks/useUserData';
import { HOST_SERVICES } from '@/lib/services/hostServices';
import type { BluuHostAPI, WantedService } from '@/types/electron';

const DEPLOYMENT_CHECK_MS = 30 * 60 * 1000;

export default function HostRunner() {
  // Any other window that opens this URL has no host bridge and runs nothing.
  const host = window.bluuHost;
  if (!host) return null;
  return (
    <AuthProvider>
      <NetworkStatusProvider>
        <UserDataProvider>
          <Services host={host} />
        </UserDataProvider>
      </NetworkStatusProvider>
    </AuthProvider>
  );
}

function Services({ host }: { host: BluuHostAPI }) {
  const { user, loading } = useAuth();
  const uid = user?.uid ?? null;
  const [wanted, setWanted] = useState<WantedService[]>([]);
  const checkDeployment = useDeploymentReload(host);

  useEffect(() => {
    let pushed = false;
    const off = host.onWanted(list => { pushed = true; setWanted(list); });
    void host.getWanted().then(list => { if (!pushed) setWanted(list); });
    return off;
  }, [host]);

  // Nobody signed in, or someone else now: this window's work is over either
  // way. The shell closes it, and a signed-in page asks for a new one.
  const startedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    startedForRef.current ??= uid;
    if (!uid || startedForRef.current !== uid) void host.signedOut();
  }, [host, loading, uid]);

  if (!uid) return null;
  return wanted.map(({ name, generation }) => {
    const Service = HOST_SERVICES[name];
    if (!Service) return null;
    return (
      <ServiceBoundary key={`${name}:${generation}:${uid}`} name={name} onFailed={() => { void host.serviceFailed(name); }}>
        <Service host={host} generation={generation} uid={uid} onIdle={checkDeployment} />
      </ServiceBoundary>
    );
  });
}

/**
 * Keeps this window from running weeks-old code (rule 9c), as
 * DeploymentRefresher does for a page. The shell refuses the reload while any
 * service is mid-something, so it lands at the next idle moment.
 */
function useDeploymentReload(host: BluuHostAPI): () => void {
  const bootIdRef = useRef<string | null>(null);
  const staleRef = useRef(false);

  const check = useCallback(async () => {
    try {
      if (!staleRef.current) {
        const res = await fetch('/api/deployment', { cache: 'no-store' });
        const id: unknown = res.ok ? (await res.json()).id : null;
        if (typeof id !== 'string') return; // "cannot tell" is not "changed"
        bootIdRef.current ??= id;
        staleRef.current = id !== bootIdRef.current;
      }
      if (staleRef.current) await host.requestReload();
    } catch {
      // Offline. The next tick asks again.
    }
  }, [host]);

  useEffect(() => {
    void check();
    const id = setInterval(check, DEPLOYMENT_CHECK_MS);
    return () => clearInterval(id);
  }, [check]);

  return useCallback(() => { void check(); }, [check]);
}

class ServiceBoundary extends Component<{ name: string; onFailed: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    Sentry.captureException(error, { tags: { area: 'shell-host', service: this.props.name } });
    this.props.onFailed();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
