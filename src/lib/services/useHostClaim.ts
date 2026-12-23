'use client';

import { useEffect, useRef, useState } from 'react';
import type { HostServiceProps } from './hostServices';

/**
 * Host side of a service that keeps nothing across a restart: claims it once and
 * says when this copy may start. Subscribe to the service's own channels in an
 * effect ABOVE this call, because the shell starts sending as soon as it answers.
 * (Time tracking claims for itself: it also takes back an open session.)
 */
export function useHostClaim(
  { host, generation }: Pick<HostServiceProps, 'host' | 'generation'>,
  name: string,
  version: number,
): boolean {
  const [claimed, setClaimed] = useState(false);
  const askedRef = useRef(false);
  useEffect(() => {
    if (askedRef.current) return;
    askedRef.current = true;
    void host.claim(name, { version, capabilities: [], generation }).then(res => {
      if (res.ok) setClaimed(true);
      else console.warn(`[host] ${name} claim refused:`, res.error);
    });
  }, [host, name, version, generation]);
  return claimed;
}
