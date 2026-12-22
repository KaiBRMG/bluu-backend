'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { copyText } from '@/lib/copyText';

/**
 * Copies text and holds `copied` for a moment, for the button's tick.
 * `copy` resolves to whether it worked; what to say is the caller's.
 */
export function useCopied() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(async (text: string) => {
    if (!(await copyText(text))) return false;
    clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => setCopied(false), 1600);
    return true;
  }, []);

  return [copied, copy] as const;
}
