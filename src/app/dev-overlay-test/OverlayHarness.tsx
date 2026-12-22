'use client';

// TEMPORARY — see page.tsx. Composes the two halves so that no single file
// imports both HeroUI and components/ui (REDESIGN.md §3.5).
import { useState } from 'react';
import { HeroHalf } from './HeroHalf';
import { RadixHalf } from './RadixHalf';

export function OverlayHarness() {
  const [radixOpen, setRadixOpen] = useState(false);
  const [showStackProbe, setShowStackProbe] = useState(false);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 p-8">
      <h1 className="text-xl font-semibold">Overlay coexistence test (Phase 0)</h1>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>Open the Radix dialog, then press Cmd/Ctrl+K. Expect: Go to modal on top, focus in its field, typing works.</li>
        <li>With both open, press Esc once. Expect: only the Go to modal closes; the Radix dialog stays.</li>
        <li>Open the HeroUI dropdown and choose &quot;Open Radix dialog&quot;. Expect: the Radix dialog opens with focus inside it.</li>
        <li>Turn on the stack probe, then open the Go to modal. Expect: the banner and the no-connection probe draw ABOVE it.</li>
        <li>Measure the unchecked Switch track against the surface (expected about 1.86:1).</li>
      </ol>
      <HeroHalf
        onOpenRadix={() => setRadixOpen(true)}
        showStackProbe={showStackProbe}
        onToggleStackProbe={setShowStackProbe}
      />
      <RadixHalf open={radixOpen} onOpenChange={setRadixOpen} showStackProbe={showStackProbe} />
    </div>
  );
}
