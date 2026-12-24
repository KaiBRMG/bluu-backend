'use client';

import { useCallback, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@heroui/react';

/** Previous and next, over a photo. */
export function PhotoSteps({ onStep }: { onStep: (delta: number) => void }) {
  return (
    <>
      <Button isIconOnly size="sm" variant="secondary" aria-label="Previous photo" className="absolute left-2 top-1/2 -translate-y-1/2" onPress={() => onStep(-1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <Button isIconOnly size="sm" variant="secondary" aria-label="Next photo" className="absolute right-2 top-1/2 -translate-y-1/2" onPress={() => onStep(1)}>
        <ChevronRight aria-hidden />
      </Button>
    </>
  );
}

/** Fetches an image ahead of need, once, so the next step paints at once. */
export function usePreload() {
  const done = useRef(new Set<string>());
  return useCallback((url: string | undefined) => {
    if (!url || done.current.has(url)) return;
    done.current.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }, []);
}

/** Left and right arrow keys, while `active`. */
export function useArrowKeys(active: boolean, onStep: (delta: number) => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') onStep(-1);
      if (e.key === 'ArrowRight') onStep(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onStep]);
}
