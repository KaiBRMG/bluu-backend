/**
 * Tasks — shared, client-safe types for the `tasks` collection.
 * See documentation/tasks.md.
 */

/**
 * A once-off task finishes; a recurring one comes round again on its chosen days.
 *
 * `'role'` IS the recurring kind. It was renamed to "Recurring" everywhere a
 * person reads it, but the stored value stays: existing documents hold it, and a
 * desktop window left open for weeks still sends and expects it (rule 9c).
 * Never show the raw value — use `KIND_LABEL`.
 */
export type TaskKind = 'once-off' | 'role';

export const KIND_LABEL: Record<TaskKind, string> = { 'once-off': 'Once-off', role: 'Recurring' };

/**
 * When a recurring task falls due. Weekdays are ISO (1 = Monday … 7 = Sunday).
 * `weekOf` is the Monday of a week the fortnightly pattern is ON. A `monthDay`
 * past the end of a month means its last day. Rules: `lib/taskRecurrence.ts`.
 */
export type TaskRecurrence =
  | { every: 'week'; weekdays: number[] }
  | { every: '2-weeks'; weekdays: number[]; weekOf: string }
  | { every: 'month'; monthDay: number };

export const ONCE_OFF_STATUSES = ['To do', 'In progress', 'Blocked', 'Done'] as const;
export const ROLE_STATUSES = ['Active', 'Paused', 'Ended'] as const;

export type OnceOffStatus = (typeof ONCE_OFF_STATUSES)[number];
export type RoleStatus = (typeof ROLE_STATUSES)[number];
export type TaskStatus = OnceOffStatus | RoleStatus;

/** Limits, enforced on the server and mirrored in the form. */
export const TASK_TITLE_MAX = 200;
export const TASK_TEXT_MAX = 20_000;

/** One task, as the API returns it. */
export interface TaskDocument {
  id: string;
  title: string;
  /** Plain-text projection of the body. Canonical — derived server-side from `textHtml`. */
  text: string;
  /** The body in the rich-text dialect (`lib/promptHtml.ts`), or null when plain. */
  textHtml: string | null;
  kind: TaskKind;
  status: TaskStatus;
  /** The one person this task belongs to. */
  assigneeUid: string;
  /** Who created it. `createdBy !== assigneeUid` means an admin assigned it. */
  createdBy: string;
  /**
   * The creator's display name, resolved server-side — only on an assigned task,
   * so an assignee who cannot read the staff directory still sees who set it.
   */
  createdByName: string | null;
  /** The creator's photo, resolved and scoped exactly like `createdByName`. */
  createdByPhotoURL: string | null;
  /** `YYYY-MM-DD`, once-off tasks only. A calendar date, not an instant. */
  dueDate: string | null;
  /**
   * Recurring tasks only. Null on one that predates recurrence (or was made by an
   * old client): it has no day, so it is never "on" and never asks at clock-out.
   */
  recurrence: TaskRecurrence | null;
  /**
   * Admin-set. While the task is due an answer (`asksAtClockOut` — for a
   * recurring one, only on its chosen days) the assignee is asked to confirm
   * before clocking out. A nudge, never a lock — "Clock Out
   * Anyway" is always there. Only an admin can set or clear it.
   */
  blocksClockOut: boolean;
  /** ISO — when a once-off task last reached Done; null otherwise. */
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a client may send on create / update. Everything else is server-derived. */
export interface TaskPayload {
  title: string;
  textHtml: string;
  kind: TaskKind;
  status: TaskStatus;
  dueDate: string | null;
  recurrence?: TaskRecurrence | null;
  /** Honoured for admins only — a non-admin sending `true` is refused. */
  blocksClockOut?: boolean;
  /** Required from an admin, and never themselves. A non-admin's task is always their own. */
  assigneeUid?: string;
}

/** What the clock-out prompt needs to name an outstanding task — nothing more. */
export type BlockingTask = Pick<TaskDocument, 'id' | 'title' | 'kind' | 'status' | 'dueDate' | 'recurrence'>;
