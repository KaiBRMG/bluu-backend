import type { ComponentType } from 'react';
import type { BluuHostAPI } from '@/types/electron';
import TrackingHostService from '@/contexts/time-tracking/hostService';
import { SNIPS_SERVICE } from '@/components/snips/protocol';
import SnipsHostService from '@/components/snips/SnipsHostService';
import NotificationsHostService from '@/lib/notifications/NotificationsHostService';
import { NOTIFICATIONS_SERVICE } from '@/lib/notifications/protocol';
import PresenceHostService from '@/lib/presence/PresenceHostService';
import type { ShellServiceName } from '@/lib/shellServicesConfig';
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
const SERVICES: Record<ShellServiceName, ComponentType<HostServiceProps>> = {
  [TRACKING_SERVICE]: TrackingHostService,
  [NOTIFICATIONS_SERVICE]: NotificationsHostService,
  [SNIPS_SERVICE]: SnipsHostService,
  presence: PresenceHostService,
};
/** By the name the shell asks for, which may be one this deployment has not heard of. */
export const HOST_SERVICES: Record<string, ComponentType<HostServiceProps> | undefined> = SERVICES;
