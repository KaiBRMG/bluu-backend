import type { TimeTrackingContextType, TimeTrackingNotice } from './types';

/** What the tracking service in the host and the tracking view in a page say to each other. */

export const TRACKING_SERVICE = 'tracking';
export const TRACKING_VERSION = 1;

/** The commands a page may send; each is the engine action of the same name. */
export const TRACKING_COMMANDS = [
  'startTracking', 'stopTracking', 'pauseTracking', 'resumeFromPause',
  'startBreak', 'endBreak', 'clockOutAndFlush',
] as const;
export type TrackingCommand = (typeof TRACKING_COMMANDS)[number];

/** Published on transitions only; a page derives the ticking figures (./clock.ts). */
export type PublishedTracking =
  { uid: string } & Pick<TimeTrackingContextType, 'displayState' | 'sessionId' | 'anchor' | 'breakBlock' | 'isLoading'>;

/** The engine sink's three effects, carried to the windows they belong in. */
export type TrackingNotice =
  | { type: 'notice'; notice: TimeTrackingNotice }
  | { type: 'timesheetChanged'; uid: string }
  | { type: 'clockedOut' };

/** The broker's opaque `resume` value, as this service writes it. */
export function resumeSessionIdOf(resume: unknown): string | null {
  const id = resume && typeof resume === 'object' ? (resume as { sessionId?: unknown }).sessionId : null;
  return typeof id === 'string' ? id : null;
}
