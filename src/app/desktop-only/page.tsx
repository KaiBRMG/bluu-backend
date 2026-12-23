import type { Metadata } from 'next';
import { cardVariants } from '@heroui/styles';
import { ArrowRight, ArrowUpRight, Info, Monitor, Send, Sparkles, type LucideIcon } from 'lucide-react';
import { BrandLogo } from '@/components/public/BrandLogo';
import { TELEGRAM_BOT_URL, TELEGRAM_BOT_USERNAME } from '@/lib/telegramConfig';

export const metadata: Metadata = {
  title: 'Bluu Rock',
  description: 'Creators, applicants and Bluu Rock staff — find your way in.',
  // Handed out as a domain, not something we want in search results — same
  // posture as the application form and the installer page.
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The front door — `/desktop-only`, public and unauthenticated.
 *
 * Every browser request that is not on the middleware allowlist is rewritten
 * here, the bare domain included, so this page is what anyone who types
 * `app.bluurock.com` sees. Three readers arrive and the page sends each one on:
 *
 * ▸ **A creator** → `@BluuRockBot`. Telegram is the only way into the creator
 *   portal (there is no `/creator/login`), so the door opens the bot, whose menu
 *   button launches the Mini App with signed `initData`. Linking to `/creator`
 *   from a browser would land them on a refusal.
 * ▸ **A prospective creator** → `/model-submissions`, the public application.
 * ▸ **Staff** → `/download`. The console only runs in the desktop app; anyone
 *   who has it should open it, everyone else installs it.
 * ▸ **Anyone else** → bluurock.com. Not an audience but a way out: someone who
 *   landed here without knowing what Bluu Rock is gets the company site.
 *
 * The three audiences are ordered by how often each one arrives, not ranked —
 * no door is filled, because a filled one would tell the others they came to the
 * wrong place — and the way out always comes last.
 *
 * A server component with plain anchors: no client JS, and no `<Link>` prefetch
 * firing RSC requests at a page whose visitors mostly leave the site (rule 9i).
 *
 * Each door is labelled by its question and action, and described by its body
 * copy — otherwise the whole row's text becomes one paragraph-long link name.
 * The wrapper around the copy is a `<div>`, not a `<span>`: a heading is flow
 * content and is invalid inside phrasing content.
 * The card classes come from `@heroui/styles` because a compound HeroUI
 * component cannot be used from a server component.
 */

interface Door {
  question: string;
  body: string;
  action: string;
  href: string;
  /** Off-site: opens in a new tab, with an outward arrow and a spoken hint. */
  external?: boolean;
  Glyph: LucideIcon;
}

const DOORS: Door[] = [
  {
    question: 'Are you a creator?',
    body: `Your portal lives in Telegram. Open @${TELEGRAM_BOT_USERNAME} and tap the menu button to see what's due.`,
    action: 'Open in Telegram',
    href: TELEGRAM_BOT_URL,
    external: true,
    Glyph: Send,
  },
  {
    question: 'Want to become a creator?',
    body: 'Tell us about yourself. Every application is read by a person and kept confidential.',
    action: 'Apply now',
    href: '/model-submissions',
    Glyph: Sparkles,
  },
  {
    question: 'Bluu Rock employee?',
    body: 'Open Bluu Backend on your desktop. Not installed yet? Download the app for macOS or Windows.',
    action: 'Download the app',
    href: '/download',
    Glyph: Monitor,
  },
  {
    question: 'Who is Bluu Rock?',
    body: 'See who we are and what we do.',
    action: 'Visit bluurock.com',
    href: 'https://bluurock.com',
    external: true,
    Glyph: Info,
  },
];

export default function FrontDoorPage() {
  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-20">
        <header className="flex flex-col gap-6 pb-8">
          <BrandLogo />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-balance">Welcome to Bluu Rock</h1>
            <p className="text-base text-pretty text-muted">Where would you like to go?</p>
          </div>
        </header>

        <nav aria-label="Choose your way in">
          <ul className="flex flex-col gap-3">
            {DOORS.map(({ question, body, action, href, external, Glyph }, i) => {
              const Arrow = external ? ArrowUpRight : ArrowRight;
              const id = `door-${i}`;
              return (
                <li key={href}>
                  {/* The whole row is the link: on a phone it is all one target. */}
                  <a
                    href={href}
                    className={`${cardVariants().base()} flex-row items-start gap-4 p-5 outline-none transition-colors hover:bg-surface-secondary focus-visible:status-focused`}
                    aria-labelledby={`${id}-q ${id}-a`}
                    aria-describedby={`${id}-b`}
                    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-foreground">
                      <Glyph aria-hidden className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <h2 id={`${id}-q`} className="text-base font-medium">{question}</h2>
                      <span id={`${id}-b`} className="mt-0.5 text-sm text-pretty text-muted">{body}</span>
                      <span id={`${id}-a`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-link">
                        {action}
                        <Arrow aria-hidden className="size-4" />
                        {/* Leading space is load-bearing: without it the
                            accessible name reads "Open in Telegram(opens…". */}
                        {external && <span className="sr-only"> (opens in a new tab)</span>}
                      </span>
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </main>
  );
}
