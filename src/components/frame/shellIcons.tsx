'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { TEAMSPACES } from '@/lib/definitions';
import { SIDEBAR_ROUTES } from '@/lib/routes';
import { PageIcon } from '@/components/PageIcon';
import type { ShellIcon } from '@/types/electron';
import { ACCOUNT_MENU } from './useAccountActions';

export type ShellIcons = Record<string, ShellIcon>;

const NAMES = [...new Set([...SIDEBAR_ROUTES.map(e => e.icon), ...TEAMSPACES.map(t => t.icon)])]
  .filter((name): name is string => !!name);

/** The account menu's icons are components, not `PageIcon` names. */
export const menuIconKey = (id: string) => `menu:${id}`;

const DRAWINGS: ReadonlyArray<[key: string, icon: ReactNode]> = [
  ...NAMES.map((name): [string, ReactNode] => [name, <PageIcon key={name} name={name} />]),
  ...ACCOUNT_MENU.map(({ id, icon: Icon }): [string, ReactNode] => [menuIconKey(id), <Icon key={id} />]),
];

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
 * data; the caller then takes it away. Read from the DOM rather than from Lucide, so whatever `PageIcon` can
 * draw the shell can too, with no second icon list to keep in step.
 */
export function ShellIconReader({ onRead }: { onRead: (icons: ShellIcons) => void }) {
  const holder = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!holder.current) return;
    let cancelled = false;
    const reads = [...holder.current.children].map(async (node, i): Promise<[string, ShellIcon]> => {
      const svg = node.querySelector('svg');
      if (svg) return [DRAWINGS[i][0], readShapes(svg)];
      const src = node.querySelector('img')?.getAttribute('src');
      return [DRAWINGS[i][0], src ? await readImage(src) : null];
    });
    void Promise.all(reads).then(entries => {
      if (!cancelled) onRead(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [onRead]);

  return (
    <div ref={holder} hidden>
      {DRAWINGS.map(([key, icon]) => <span key={key}>{icon}</span>)}
    </div>
  );
}
