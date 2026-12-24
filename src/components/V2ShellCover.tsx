import { V2_GATE_SCRIPT } from '@/lib/v2Gate';

/**
 * TEMPORARY (lib/v2Gate.ts). The black window itself, in the page's HTML so it
 * is there from the first paint. Above everything but the update dialog and the
 * no-connection one.
 */
export default function V2ShellCover() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: V2_GATE_SCRIPT }} />
      {/* eslint-disable-next-line no-restricted-syntax -- a black window, whatever the theme */}
      <div aria-hidden className="fixed inset-0 z-[100015] hidden bg-black [html[data-v2-gate]_&]:block" />
    </>
  );
}
