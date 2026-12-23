'use client';

import { useEffect } from 'react';
import { Send } from 'lucide-react';
import { BrandLogo } from '@/components/public/BrandLogo';
import { celebrateOnce } from '@/lib/celebrate';
import { Pass } from './Pass';

interface DoneProps {
  firstName: string;
  name: string;
  passNo: string;
  issuedAt: string | null;
  completedAt: string | null;
  telegram: string;
  /** True only in the moment of submitting — a revisit is quiet. */
  celebrate: boolean;
}

/**
 * The end of onboarding: the same pass they were handed on arrival, now
 * stamped "Onboarded". Closing the loop on the object they started with is the
 * whole celebration — plus one confetti burst, the same single burst the
 * application's thank-you screen uses, and only in the moment of sending.
 * Reopening the link later shows the stamped pass without the fanfare.
 */
export function Done({ firstName, name, passNo, issuedAt, completedAt, telegram, celebrate }: DoneProps) {
  useEffect(() => (celebrate ? celebrateOnce(620) : undefined), [celebrate]);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 sm:px-8">
      <header className="pt-6 sm:pt-9"><BrandLogo className="h-8" /></header>

      <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-16">
        <div className="mx-auto w-[min(66vw,17rem)] lg:order-2 lg:w-full">
          <Pass name={name} passNo={passNo} issuedAt={issuedAt} stamped stampedAt={completedAt} arrive={false} />
        </div>

        <div className="flex flex-col lg:order-1">
          <h1 className="text-4xl font-semibold tracking-tight text-balance [overflow-wrap:anywhere] sm:text-5xl">
            {celebrate ? `That’s everything, ${firstName}.` : `You’re all set, ${firstName}.`}
          </h1>
          <p className="mt-4 max-w-[44ch] text-lg leading-relaxed text-muted">
            Your onboarding is with the Bluu Rock team. We’ll message you on Telegram to get you set up
            {telegram ? '' : ' — keep an eye out'}.
          </p>
          {/* Plain text, not a pill: nothing here is clickable. */}
          {telegram && (
            <p className="mt-5 flex items-center gap-2 text-base">
              <Send className="size-5 shrink-0 text-accent" aria-hidden />
              <span className="[overflow-wrap:anywhere]">
                We’ll write to <span className="font-semibold">@{telegram}</span>
              </span>
            </p>
          )}
          <p className="mt-8 text-sm leading-relaxed text-muted">
            You can close this page. If something changes before we speak, just tell us on Telegram.
          </p>
        </div>
      </div>
    </div>
  );
}
