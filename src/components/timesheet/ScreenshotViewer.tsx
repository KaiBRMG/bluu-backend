'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Modal, Skeleton } from '@heroui/react';
import type { ScreenshotGroup } from '@/hooks/useAdminScreenshots';

/** Loading state lives with the URL: a new picture starts unloaded. */
function Screen({ url, alt }: { url: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && <Skeleton className="aspect-video w-full rounded-lg" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        className={loaded ? 'max-h-[75vh] max-w-full rounded-lg object-contain' : 'hidden'}
        onLoad={() => setLoaded(true)}
      />
    </>
  );
}

/**
 * One screenshot at full size. Left and right (buttons or arrow keys) walk every
 * screen of every capture in the day; Escape closes (the Modal's own).
 */
export function ScreenshotViewer({
  groups,
  openAt,
  onChange,
  formatTime,
}: {
  groups: ScreenshotGroup[];
  openAt: [number, number] | null;
  onChange: (next: [number, number] | null) => void;
  formatTime: (iso: string) => string;
}) {
  // The last one viewed stays drawn while the dialog fades out.
  const [last, setLast] = useState(openAt);
  if (openAt && openAt !== last) setLast(openAt);
  const at = openAt ?? last;

  const flat = groups.flatMap((g, gi) => g.screens.map((_, si) => [gi, si] as [number, number]));
  const index = at ? flat.findIndex(([g, s]) => g === at[0] && s === at[1]) : -1;
  const group = at ? groups[at[0]] : undefined;
  const screen = at ? group?.screens[at[1]] : undefined;

  const step = (delta: number) => {
    const next = flat[index + delta];
    if (next) onChange(next);
  };

  // On the window: the dialog itself takes focus on open, above any handler
  // that could sit inside it.
  const open = openAt !== null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <Modal.Backdrop isOpen={openAt !== null} onOpenChange={open => !open && onChange(null)}>
      <Modal.Container size="cover">
        <Modal.Dialog aria-label="Screenshot">
          <Modal.CloseTrigger />
          {group && screen && (
            <>
              <Modal.Body className="flex min-h-0 flex-1 items-center justify-center">
                <Screen key={screen.url} url={screen.url} alt={`Screenshot at ${formatTime(group.timestampUTC)}`} />
              </Modal.Body>
              <Modal.Footer className="items-center justify-center gap-4">
                {/* aria-disabled, not disabled: a disabled button drops focus at the last screen. */}
                <Button isIconOnly variant="secondary" aria-label="Previous screenshot" aria-disabled={index <= 0} className={index <= 0 ? 'opacity-50' : undefined} onPress={() => step(-1)}>
                  <ChevronLeft aria-hidden className="size-5" />
                </Button>
                <p className="text-sm tabular-nums" aria-live="polite">
                  {formatTime(group.timestampUTC)}
                  {group.screenCount > 1 && (
                    <span className="text-muted"> · Screen {screen.screenIndex + 1} of {group.screenCount}</span>
                  )}
                </p>
                <Button isIconOnly variant="secondary" aria-label="Next screenshot" aria-disabled={index >= flat.length - 1} className={index >= flat.length - 1 ? 'opacity-50' : undefined} onPress={() => step(1)}>
                  <ChevronRight aria-hidden className="size-5" />
                </Button>
              </Modal.Footer>
            </>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
