'use client';

import { useEffect } from 'react';
import { Check } from 'lucide-react';
import { BrandLogo } from '@/components/public/BrandLogo';
import { celebrateOnce } from '@/lib/celebrate';

/**
 * The applicant's completion moment: the same beat as `/onboarding/done`, a
 * once-ever screen for a person who crosses it exactly once, so it uses that
 * screen's seal, tick and rise plus one confetti burst.
 *
 * Every base style is the FINAL state, so the screen renders correctly if the
 * animation never runs; the global reduced-motion reset collapses all of it.
 */
export function ThankYou({ name }: { name: string }) {
  useEffect(() => celebrateOnce(420), []);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-16 text-center">
      <span className="onboard-seal grid size-20 place-items-center rounded-full bg-success-soft" aria-hidden>
        <Check className="onboard-tick size-10 text-success" strokeWidth={2.5} />
      </span>
      <h1 className="onboard-rise mt-8 max-w-[18ch] text-3xl font-semibold text-balance [animation-delay:120ms] [overflow-wrap:anywhere]">
        Thank you{name ? `, ${name}` : ''}!
      </h1>
      <p className="onboard-rise mt-3 max-w-[34ch] text-lg [animation-delay:200ms]">
        Your submission has been received.
      </p>
      <p className="onboard-rise mt-6 max-w-[42ch] text-sm leading-relaxed text-muted [animation-delay:280ms]">
        Our team reviews every application by hand. If you&rsquo;re a fit, we&rsquo;ll reach out on
        the contact you gave us. You can close this page now.
      </p>
      <div className="onboard-rise mt-12 [animation-delay:360ms]"><BrandLogo className="h-9" /></div>
    </div>
  );
}
