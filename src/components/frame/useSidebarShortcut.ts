'use client';

import { useEffect } from 'react';
import { isTypingTarget } from '@/lib/unsavedTyping';

/** Cmd/Ctrl+B collapses the sidebar, whichever one is showing. Not while typing: there it means bold. */
export function useSidebarShortcut(toggle: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b' && !isTypingTarget(e.target)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
}
