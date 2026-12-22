'use client';

/**
 * What the header needs from the page, and nothing else (final-redesign.md §8.2).
 * The header's title comes from the route list, so it is there the moment a
 * navigation starts. A record page (a fan, an agent, a module) adds the record's
 * name once its data has loaded with `usePageTitle({ record })`; until then the
 * route list's generic name stands in.
 *
 * `PageActions` is the slot for a page's buttons (Resources' "New resource"). A
 * page not yet redesigned keeps its own buttons until its phase (REDESIGN.md §4.8).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface PageTitleState {
  record: string | null;
  setRecord: (name: string | null) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  actionsTarget: HTMLElement | null;
  setActionsTarget: (el: HTMLElement | null) => void;
}

const PageTitleContext = createContext<PageTitleState | null>(null);

function useState_(): PageTitleState {
  const ctx = useContext(PageTitleContext);
  if (!ctx) throw new Error('Page title hooks must be used inside the app frame');
  return ctx;
}

export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [record, setRecord] = useState<string | null>(null);
  const [actionsTarget, setActionsTarget] = useState<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const value = useMemo(
    () => ({ record, setRecord, headingRef, actionsTarget, setActionsTarget }),
    [record, actionsTarget],
  );
  return <PageTitleContext.Provider value={value}>{children}</PageTitleContext.Provider>;
}

/** The header's read side. */
export function usePageTitleState() {
  const { record, headingRef, setActionsTarget } = useState_();
  return { record, headingRef, setActionsTarget };
}

/**
 * Name the record this page is showing. Cleared when the page unmounts, so the
 * next page never inherits it. Pass null/undefined while the record is loading.
 */
export function usePageTitle({ record }: { record?: string | null }) {
  const { setRecord } = useState_();
  const name = record ?? null;
  useEffect(() => {
    setRecord(name);
    return () => setRecord(null);
  }, [name, setRecord]);
}

/** Move keyboard focus to the header's `<h1>` (Growth Tracking does this on a view change). */
export function usePageHeading() {
  const { headingRef } = useState_();
  const focus = useCallback(() => headingRef.current?.focus(), [headingRef]);
  return { focus };
}

/** Render children in the header's actions slot (middle of the header). */
export function PageActions({ children }: { children: ReactNode }) {
  const { actionsTarget } = useState_();
  return actionsTarget ? createPortal(children, actionsTarget) : null;
}
