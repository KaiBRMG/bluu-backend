import type { PendingRecording } from '@/types/electron';
import type { SnipRow } from '@/types/snips';

/** What the snips service in the host and a page say to each other. */

export const SNIPS_SERVICE = 'snips';
export const SNIPS_VERSION = 1;

export type SnipToast =
  | { kind: 'dismiss'; id: string }
  | { kind: 'loading'; id: string; title: string; description?: string }
  | {
      kind: 'success' | 'info' | 'error';
      /** The loading toast this replaces. */
      id?: string;
      title: string;
      description?: string;
      action?: 'screen-settings';
    };

/** Where the engine's visible effects go: this page, or through the shell to the pages. */
export interface SnipSink {
  toast: (toast: SnipToast) => void;
  /** Lets an open Snipping Tool page add the new row without polling. */
  created: (snip: SnipRow) => void;
  /** An upload is running, so this copy must not be replaced. */
  busy: (value: boolean) => void;
}

export interface SnipProgress { token: string; sent: number; total: number }

export type SnipNotice =
  | { type: 'toast'; toast: SnipToast }
  | { type: 'created'; snip: SnipRow }
  | { type: 'progress'; progress: SnipProgress };

export interface PublishedSnips {
  uid: string;
  pending: PendingRecording[];
}

/** `start` and `discard` answer as the shell does; `retryUploads` answers at once. */
export type SnipCommand = 'start' | 'discard' | 'retryUploads';
