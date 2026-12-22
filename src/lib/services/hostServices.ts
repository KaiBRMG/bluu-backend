import type { ComponentType } from 'react';
import type { BluuHostAPI } from '@/types/electron';
import TrackingHostService from '@/contexts/time-tracking/hostService';
import { TRACKING_SERVICE } from '@/contexts/time-tracking/protocol';

export interface HostServiceProps {
  host: BluuHostAPI;
  /** Passed back in the claim, so a copy the shell has replaced is refused. */
  generation: number;
  uid: string;
  /** Call when the service is no longer mid-something: a stale host may reload. */
  onIdle: () => void;
}

/** Every service the host can run. Adding one is a web deploy. */
export const HOST_SERVICES: Record<string, ComponentType<HostServiceProps> | undefined> = {
  [TRACKING_SERVICE]: TrackingHostService,
};
