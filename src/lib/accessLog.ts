/**
 * Access history vocabulary — shared by the service that writes
 * `user-access-log` and the registry panel that renders it.
 */

export type AccessLogAction =
  | 'registered'
  | 'end_date_changed'
  | 'converted'
  | 'revoked'
  | 'expired'
  | 'archived'
  | 'restored'
  | 'group_added'
  | 'group_removed'
  | 'pages_changed';

/** Small, display-only facts about an entry. Never queried (index-exempt). */
export interface AccessLogDetails {
  accountType?: string;
  /** ISO, or null for "no end date". */
  endsAt?: string | null;
  /** Group id. */
  group?: string;
  granted?: string[];
  removed?: string[];
}

export interface AccessLogEntry {
  id: string;
  action: AccessLogAction;
  /** Who did it, as they were named then. "System" for the expiry cron. */
  actorName: string;
  /** ISO. */
  at: string;
  details: AccessLogDetails;
}
