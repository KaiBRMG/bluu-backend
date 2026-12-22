'use client';

import { useEffect, type RefObject } from 'react';
import { isTypingTarget } from '@/lib/unsavedTyping';

/** `/` puts the cursor in the page's search field (REDESIGN.md §4.7), unless something is open over the page. */
export function useSlashFocus(ref: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // `altKey` is allowed: some layouts need AltGr to type a slash.
      if (e.key !== '/' || e.metaKey || e.ctrlKey || isTypingTarget(e.target)) return;
      // Not `alertdialog`: a toast is one, and it covers nothing.
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      ref.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ref]);
}
