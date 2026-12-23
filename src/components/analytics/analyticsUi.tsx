'use client';

/**
 * Small atoms shared by the analytics and sales surfaces.
 *
 * The two attribution sentences are **copy of record**, and they appear on the
 * Sales Report, the dispute dialog, Chatter Analytics and CA Admin → Sales. One
 * constant each. Who Bluu Backend holds a sale on can differ after a dispute or
 * an admin reassignment, which every ledger row states (`SaleHolderNote`).
 */
import Link from 'next/link';
import { Info } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button, Card, Tooltip } from '@heroui/react';
import { StatTile } from '@/components/charts/StatTile';
import { LoadError as LoadErrorAlert } from '@/components/states/LoadError';
import { cn } from '@/lib/utils';
import { profileLinkForKey } from '@/lib/fans/fanIdentity';

/**
 * How Bluu Backend's ledger (`ca-sales` — pay, the Sales Report, CA Admin →
 * Sales, disputes, Chatter Analytics) credits a sale: every sale, PPVs
 * included, goes to the agent the shift schedule had on the account. Since the
 * OnlyMonster cutover (6 Nov 2026) a sale with nobody — or several — on shift is
 * unassigned; before it, BuddyX's own pick filled that gap.
 */
export const LEDGER_TIPS_ATTRIBUTION =
  'Tips are credited to the chat agent on shift on the account at the time of sale — unassigned when nobody was scheduled (before 6 Nov 2026, BuddyX’s pick)';
export const LEDGER_PPV_ATTRIBUTION =
  'PPV sales are credited to the chat agent on shift on the account when the fan unlocks it, not the sender — unassigned when nobody was scheduled (before 6 Nov 2026, the sender)';

/**
 * Gross vs net, said the same way everywhere. Every money figure on an
 * analytics surface is labelled one or the other; these are the sentences
 * behind the labels. OnlyFans' split is `net = gross × 0.8` (verified per
 * transaction in OnlyMonster's data).
 */
export const GROSS_NOTE = 'Gross — what the fan paid. Net is 80% of gross; OnlyFans keeps 20%.';
/** Net on Bluu's own ledger (pay, the Sales Report, CA Admin): the deduction is configurable, so no fixed 80%. */
export const LEDGER_NET_NOTE = 'Net — gross less the platform deduction (OnlyFans’ share; 20% unless CA Admin → Rates says otherwise). Pay is worked out on net.';
export const NET_NOTE = 'Net — what the creator receives: 80% of gross, after OnlyFans keeps 20%. Matches OnlyFans’ own earnings statement to within a few cents.';
/**
 * The archived BuddyX link figures are a bare number, not a {gross, net} pair:
 * link revenue and a link fan's total spent. Its API never said which they are.
 */
export const LINK_REVENUE_NOTE = 'As BuddyX reported it for the link (archived) — it never said whether this is gross or net.';

/**
 * An `Info` icon carrying a sentence. Keyboard-focusable, and never the only
 * carrier of meaning — the thing it sits beside must read on its own.
 */
export function InfoTip({ text, className }: { text: string; className?: string }) {
  return (
    <Tooltip delay={0}>
      <Button isIconOnly size="sm" variant="ghost" aria-label={text} className={cn('size-6 min-w-6 shrink-0 text-muted', className)}>
        <Info className="size-3.5" aria-hidden />
      </Button>
      <Tooltip.Content className="max-w-64">{text}</Tooltip.Content>
    </Tooltip>
  );
}

/** The fan report for a fan id or registry key. */
export const fanReportHref = (fanKey: string) => `/ca-portal/fan-analytics/${encodeURIComponent(fanKey)}`;

const FAN_LINK =
  'rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus';

/**
 * A fan: the name when we know it, otherwise the OnlyFans id in mono. Never
 * "Unknown" — an id is a fact, "Unknown" is a shrug.
 *
 * `linkToReport` (pass it only when the viewer has Fan Analytics) makes either
 * form open the fan's report; without it an unnamed fan links to their
 * OnlyFans profile instead.
 */
export function FanLabel({
  name,
  fanId,
  className,
  linkToReport = false,
}: {
  name: string | null | undefined;
  fanId: string;
  className?: string;
  linkToReport?: boolean;
}) {
  if (!fanId) return <span className={cn(name ? 'truncate' : 'text-muted', className)}>{name || '—'}</span>;
  if (linkToReport) {
    return (
      <Link
        href={fanReportHref(fanId)}
        prefetch={false}
        title={`Fan ${fanId}`}
        className={cn(FAN_LINK, name ? 'truncate' : 'font-mono text-xs text-muted', className)}
      >
        {name || fanId}
      </Link>
    );
  }
  if (name) return <span className={cn('truncate', className)} title={`Fan ${fanId}`}>{name}</span>;
  return (
    <a
      href={profileLinkForKey(fanId)}
      target="_blank"
      rel="noreferrer"
      className={cn(FAN_LINK, 'font-mono text-xs text-muted', className)}
    >
      {fanId}
    </a>
  );
}

/** The grey attribute chip: a fact about a row, never its state. */
export function AttrChip({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex items-center rounded-md bg-default px-1.5 py-0.5 text-xs text-foreground', className)}>
      {children}
    </span>
  );
}

/** A colour key square for a chart legend. Identity is never the square alone. */
export function LegendSwatch({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} aria-hidden />;
}

/**
 * The segmented-control item class — re-exported from Growth Tracking, which
 * owns the measured on-state (DESIGN.md §5, ToggleGroup). One definition.
 */
export { SEGMENT_ITEM_CLASS as SEGMENT } from '@/lib/surfaces';

/** A headline figure (`StatTile`) that can say its money basis, explain itself and link its hint. */
export function KpiTile({
  label,
  value,
  meta,
  tip,
  href,
  basis,
}: {
  label: string;
  value: string;
  meta?: React.ReactNode;
  tip?: string;
  href?: string;
  /** Money tiles say which figure they are — never leave gross vs net to a guess. */
  basis?: MoneyTag;
}) {
  return (
    <StatTile
      label={<>{label}{basis && <BasisTag basis={basis} />}{tip && <InfoTip text={tip} className="-my-1" />}</>}
      value={value}
      hint={meta && href ? <a href={href} className={FAN_LINK}>{meta}</a> : meta}
    />
  );
}

/** Which money figure a label is: either half of the gross/net pair, or a bare number never qualified. */
export type MoneyTag = 'gross' | 'net' | 'reported';

const BASIS_TAG: Record<MoneyTag, { text: string; note: string; className: string }> = {
  gross: { text: 'Gross', note: GROSS_NOTE, className: 'border-transparent bg-default text-foreground' },
  net: { text: 'Net', note: NET_NOTE, className: 'border-border text-foreground' },
  reported: { text: 'As reported', note: LINK_REVENUE_NOTE, className: 'border-dashed border-border text-foreground' },
};

/**
 * The basis label on a money figure — `Gross`, `Net` or `As reported`. **The
 * tag is the label**: it sits beside the figure's name and the word is never
 * repeated in that name ("Earnings Gross", not "Gross earnings Gross").
 * Greyscale (an attribute, not a state), and never the word alone: gross is a
 * filled chip, net an outlined one, as-reported a dashed one, so two figures
 * read as different before either tag is read. The split is on hover.
 */
export function BasisTag({ basis, note }: { basis: MoneyTag; /** Overrides the hover sentence — `LEDGER_NET_NOTE` on ledger surfaces. */ note?: string }) {
  const tag = BASIS_TAG[basis];
  return (
    <span
      title={note ?? tag.note}
      className={cn('shrink-0 whitespace-nowrap rounded-md border px-1 text-xs font-medium leading-4', tag.className)}
    >
      {tag.text}
    </span>
  );
}

/** One titled part of a report: heading (+ basis tag on money), what it shows, then the chart or table. */
export function ReportSection({ title, basis, note, action, children, className }: {
  title: string;
  basis?: MoneyTag;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <Card role="region" aria-labelledby={id} className={cn('min-w-0 gap-4', className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="flex items-center gap-1.5 text-base font-medium">{title}{basis && <BasisTag basis={basis} />}</h2>
          {note && <p className="max-w-prose text-sm text-muted">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

/** One fact in a definition list: label (+ basis tag on money), figure, optional Meta line. */
export function Fact({ label, value, meta, basis }: { label: string; value: string; meta?: string; basis?: MoneyTag }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-xs text-muted">
        {label}
        {basis && <BasisTag basis={basis} />}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
      {meta && <dd className="text-xs text-muted">{meta}</dd>}
    </div>
  );
}

/** `LoadError` under the name and props the analytics pages use. */
export function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <LoadErrorAlert message={error} onRetry={onRetry} />;
}
