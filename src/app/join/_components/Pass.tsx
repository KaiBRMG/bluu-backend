'use client';

import { useRef } from 'react';
import { BrandLogo } from '@/components/public/BrandLogo';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { cn } from '@/lib/utils';

/** A hole punched through the card: the page shows through it. */
const HOLE = 'bg-background ring-1 ring-border inset-shadow-sm';

interface PassProps {
  name: string;
  passNo: string;
  /** ISO date the application was approved — "Issued" on the pass. */
  issuedAt: string | null;
  /** Stamped "Onboarded" — the completion state. */
  stamped?: boolean;
  /** ISO date printed in the stamp. Defaults to now (the moment of submitting). */
  stampedAt?: string | null;
  /** Sets finished, shown as punched holes (the set-break beat). Omit for none. */
  punches?: number;
  /** How many punch positions the pass has — one per set. */
  punchSlots?: number;
  /** Plays the arrival (drop + sheen). Off when the pass is re-shown. */
  arrive?: boolean;
  className?: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** The name's size, in % of the card's width: smaller for a word that would not fit on one line. */
function nameSize(name: string): number {
  const longest = Math.max(1, ...name.split(/[\s-]+/).map((word) => word.length));
  return Math.min(11, 150 / longest);
}

function formatDate(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * The welcome pass: the creator's name on a credential, handed over on arrival.
 *
 * Every field on it is TRUE — their name as they applied, the day they were
 * approved, a reference derived from their record — because a pass that
 * printed an invented rank or "1 of 50" would be a claim, and the surface
 * earns exclusivity from facts only.
 *
 * Two layers so two transforms never fight: the OUTER element carries the
 * pointer tilt (set straight on the style, no re-render), the INNER carries the
 * resting rotation and the one-off drop animation.
 */
export function Pass({
  name,
  passNo,
  issuedAt,
  stamped = false,
  stampedAt = null,
  punches,
  punchSlots = 3,
  arrive = true,
  className,
}: PassProps) {
  const tiltRef = useRef<HTMLDivElement>(null);

  // Pointer tilt, fine pointers only: a hover-less phone gets the still card,
  // and reduced-motion users get no tilt at all.
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (prefersReducedMotion()) return;
    const el = tiltRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${(x * 10).toFixed(2)}deg) rotateX(${(-y * 10).toFixed(2)}deg)`;
  };
  const onLeave = () => {
    if (tiltRef.current) tiltRef.current.style.transform = '';
  };

  return (
    <div
      ref={tiltRef}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={cn('transition-transform duration-200 ease-out will-change-transform', className)}
    >
      <div
        className={cn('relative', arrive && 'pass-drop')}
        // Not a utility class: the drop animates `transform`, and has to end on it.
        style={{ transform: 'rotate(-2deg)' }}
      >
        <article
          aria-label={`Bluu Rock pass for ${name}`}
          className="@container relative flex aspect-[5/7] w-full flex-col overflow-hidden rounded-3xl border border-border bg-surface"
        >
          {/* The punched lanyard slot. Filled with the page ground, so it reads
              as a hole through the laminate rather than a mark printed on it. */}
          <span
            aria-hidden
            className={cn('mx-auto mt-4 h-2.5 w-14 shrink-0 rounded-full', HOLE)}
          />

          <div className="flex shrink-0 items-center justify-between px-[7cqw] pt-[5cqw]">
            <BrandLogo className="h-7" />
            {punches === undefined ? (
              <span className="text-xs font-medium text-muted">Talent</span>
            ) : (
              // Punched holes, like a ticket: filled with the page ground, so
              // each reads as a hole through the laminate.
              <span className="flex gap-1.5" role="img" aria-label={`${punches} of ${punchSlots} sets done`}>
                {Array.from({ length: punchSlots }).map((_, i) => (
                  <span
                    key={i}
                    className={cn('size-3.5 rounded-full', i < punches ? HOLE : 'border border-muted')}
                  />
                ))}
              </span>
            )}
          </div>

          {/* Their initials, embossed into the laminate — the space a photo
              would take on a real pass, filled with something that is theirs
              without putting their face on a link that can be forwarded. */}
          {/* The stamp takes this spot once onboarded — never both. */}
          {!stamped && (
            <span
              aria-hidden
              className="pointer-events-none absolute top-[17%] right-[5cqw] text-[40cqw] leading-none font-bold tracking-[-0.06em] text-transparent select-none [-webkit-text-stroke:1.5px_var(--separator)]"
            >
              {initials(name)}
            </span>
          )}

          <div className="relative flex min-h-0 flex-1 flex-col justify-end px-[7cqw] pb-[6cqw]">
            <p
              className="leading-[1.05] font-semibold tracking-[-0.03em] text-balance [overflow-wrap:anywhere]" style={{ fontSize: `${nameSize(name)}cqw` }}
            >
              {name}
            </p>

            <dl className="mt-[6cqw] grid grid-cols-2 gap-x-4 gap-y-[3cqw] border-t border-separator pt-[4cqw]">
              <div>
                <dt className="text-xs text-muted">Role</dt>
                <dd className="text-[max(0.8125rem,4.4cqw)] font-semibold">Creator</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Status</dt>
                <dd className="text-[max(0.8125rem,4.4cqw)] font-semibold">{stamped ? 'Onboarded' : 'Approved'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Issued</dt>
                <dd className="text-[max(0.8125rem,4.4cqw)] font-semibold tabular-nums">{formatDate(issuedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Pass no.</dt>
                <dd className="text-[max(0.8125rem,4.4cqw)] font-semibold tabular-nums">{passNo}</dd>
              </div>
            </dl>
          </div>

          <div
            className="flex shrink-0 items-center justify-between gap-3 px-[7cqw] py-[3.5cqw] text-[max(0.75rem,3cqw)] font-semibold bg-accent text-accent-foreground"
          >
            <span>Onboarding</span>
            <span className="whitespace-nowrap">Non-transferable</span>
          </div>

          {arrive && <span aria-hidden className="pass-sheen pointer-events-none absolute inset-0" />}

          {stamped && (
            <span
              className="pass-stamp pointer-events-none absolute top-[22%] right-5 grid place-items-center rounded-lg border-[3px] border-accent px-3 py-1.5 text-center text-accent"
              style={{ transform: 'rotate(-9deg)' }}
            >
              <span className="text-lg leading-none font-bold">Onboarded</span>
              <span className="mt-1 text-xs font-semibold tabular-nums">
                {formatDate(stampedAt)}
              </span>
            </span>
          )}
        </article>
      </div>
    </div>
  );
}
