'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { TEAMSPACES } from '@/lib/definitions';
import { SIDEBAR_ROUTES } from '@/lib/routes';
import { PageIcon } from '@/components/PageIcon';
import type { ShellIcon } from '@/types/electron';

export type ShellIcons = Record<string, ShellIcon>;

const NAMES = [...new Set([...SIDEBAR_ROUTES.map(e => e.icon), ...TEAMSPACES.map(t => t.icon)])]
  .filter((name): name is string => !!name);

async function readImage(src: string): Promise<ShellIcon> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve({ image: String(reader.result) });
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null; // the row is drawn without its picture
  }
}

function readShapes(svg: SVGElement): ShellIcon {
  return {
    shapes: [...svg.children].map(child => [
      child.tagName,
      Object.fromEntries([...child.attributes].map(a => [a.name, a.value])),
    ]),
  };
}

/**
 * Draws every sidebar icon once, out of sight, and hands back the drawings as
 * data. Read from the DOM rather than from Lucide, so whatever `PageIcon` can
 * draw the shell can too, with no second icon list to keep in step.
 */
export function ShellIconReader({ onRead }: { onRead: (icons: ShellIcons) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);

  useLayoutEffect(() => {
    if (done || !holder.current) return;
    let cancelled = false;
    const reads = [...holder.current.children].map(async (node, i): Promise<[string, ShellIcon]> => {
      const svg = node.querySelector('svg');
      if (svg) return [NAMES[i], readShapes(svg)];
      const src = node.querySelector('img')?.getAttribute('src');
      return [NAMES[i], src ? await readImage(src) : null];
    });
    void Promise.all(reads).then(entries => {
      if (cancelled) return;
      setDone(true);
      onRead(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [done, onRead]);

  if (done) return null;
  return (
    <div ref={holder} hidden>
      {NAMES.map(name => <span key={name}><PageIcon name={name} /></span>)}
    </div>
  );
}
