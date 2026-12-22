'use client';

import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';

export interface ServerDraft<T> {
  /** What the form shows and edits. */
  draft: T;
  setDraft: Dispatch<SetStateAction<T>>;
  /** The draft differs from what the server holds — what the save bar shows. */
  dirty: boolean;
  /** Back to what the server holds (Cancel). */
  reset: () => void;
  /** After a successful save: `saved` is now what the server holds. */
  markSaved: (saved: T) => void;
}

/**
 * A form's editable copy of what the server holds, for the Form pattern's save
 * bar (`FormSection.tsx`).
 *
 * **It reloads only when the server's CONTENT changes** — compared as JSON —
 * never because a fresh object arrived with the same values. `users/{uid}` is
 * rewritten by presence every ten minutes and its nested maps come back as new
 * objects each time, so a form keyed on the snapshot threw away whatever the
 * person was halfway through typing. When the content really does change (a
 * save from another window, the Telegram webhook), the server wins and the draft
 * is replaced. Adjusted during render rather than in an effect, so no frame
 * shows the stale values.
 *
 * `server` is null while it is still loading; the draft shows `placeholder`
 * until it arrives, and is never dirty before then.
 */
export function useServerDraft<T>(server: T): ServerDraft<T>;
export function useServerDraft<T>(server: T | null, placeholder: T): ServerDraft<T>;
export function useServerDraft<T>(server: T | null, placeholder?: T): ServerDraft<T> {
  const serverKey = server === null ? null : JSON.stringify(server);
  const [original, setOriginal] = useState<T | null>(server);
  const [draft, setDraft] = useState<T>(() => (server ?? placeholder) as T);
  const [syncedKey, setSyncedKey] = useState(serverKey);
  if (serverKey !== syncedKey) {
    setSyncedKey(serverKey);
    if (server !== null) {
      setOriginal(server);
      setDraft(server);
    }
  }

  const dirty = useMemo(
    () => original !== null && JSON.stringify(draft) !== JSON.stringify(original),
    [draft, original],
  );

  return {
    draft,
    setDraft,
    dirty,
    reset: () => { if (original !== null) setDraft(original); },
    markSaved: saved => { setOriginal(saved); setDraft(saved); },
  };
}
