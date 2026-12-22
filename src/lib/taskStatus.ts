import type { TaskStatus } from '@/types/task';

/** A HeroUI colour, as `Chip` takes it. */
export type TaskStatusTone = 'default' | 'accent' | 'success' | 'warning';

/**
 * Status → HeroUI tone. Warning waits on something, accent is moving, success
 * is finished, default is not started or over. The status word always shows
 * too, so the colour is never the only signal.
 */
export const TASK_STATUS_TONE: Record<TaskStatus, TaskStatusTone> = {
  'To do': 'default',
  'In progress': 'accent',
  'Blocked': 'warning',
  'Done': 'success',
  'Active': 'accent',
  'Paused': 'warning',
  'Ended': 'default',
};
