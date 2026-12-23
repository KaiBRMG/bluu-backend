'use client';

import { createContext, useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { ReceiptText, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { Alert, Button, Chip, Skeleton } from '@heroui/react';
import { Button as TextButton } from 'react-aria-components';
import { BasisTag } from '@/components/analytics/analyticsUi';
import { StatTile } from '@/components/charts/StatTile';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { UserAvatar } from '@/components/people/UserAvatar';
import { MonthPicker } from '@/components/salary/MonthPicker';
import { HintedLabel } from '@/components/salary/SalaryClock';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useCreatorMap } from '@/hooks/useCreators';
import { SALARY_HISTORY_START_MONTH } from '@/lib/salary/salaryConstants';
import { formatMonthLabel, formatMonthLabelShort } from '@/lib/salary/salaryDate';
import { formatHours, formatUsd, formatUsdCompact, pluralise, signedMoneyClass } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

/**
 * The month above the roster: which creators the money came from, whether any of
 * it rests on one person, and what it cost.
 *
 * - **Magnitude is drawn against one shared scale, never per row**, or every
 *   agent's best creator would look equally large.
 * - **Deltas carry no colour.** A month-over-month fall is information, not an
 *   error; the few movements that need acting on are named under "to check".
 * - **Month-over-month is gross only.** Comparing payroll would cost a second
 *   full month build for a figure nobody reconciles.
 *
 * A finalised month's *totals* are frozen while its sales rows stay live, so a
 * late sale moves the revenue columns and not the payroll ones.
 */

/** Creator columns before the rest fold into one; the leaderboard answers the long tail better. */
const DEFAULT_CREATOR_COLUMNS = 10;

interface OverviewAgent {
  uid: string;
  displayName: string;
  photoURL: string | null;
  gross: number;
  /** Gross less the platform deduction — what the agent actually brought in. */
  net: number;
  commission: number;
  wage: number;
  salary: number;
  hours: number;
  saleCount: number;
  tierPercent: number | null;
  status: 'open' | 'finalized';
  overriddenDays: number;
  missingShiftDays: number;
  byCreator: Record<string, number>;
  /** Accounts on this agent's own shifts this month — the roster, not the sales. */
  accountCount: number;
  /** Accounts they covered for someone else and hold none of themselves. */
  coverAccountCount: number;
  previousGross: number | null;
}

interface OverviewCreator {
  name: string;
  gross: number;
  count: number;
  /** Agents who recorded a sale on this creator — a revenue fact. */
  agentCount: number;
  /** Agents rostered onto this creator — a coverage fact. `null` when unreadable. */
  assignedAgentCount: number | null;
  previousGross: number | null;
}

interface OverviewResponse {
  month: string;
  previousMonth: string;
  agents: OverviewAgent[];
  creators: OverviewCreator[];
  totals: {
    gross: number;
    previousGross: number;
    net: number;
    /** The platform cut behind `net`, 0–1. `null` only when there are no agents. */
    deductionRate: number | null;
    commission: number;
    wage: number;
    payroll: number;
    /** `net − payroll`. */
    profit: number;
    hours: number;
    saleCount: number;
    agentCount: number;
    earningAgentCount: number;
    creatorCount: number;
    finalizedCount: number;
    overriddenDays: number;
    missingShiftDays: number;
  };
  attention: {
    agentsWithoutSales: Array<{ uid: string; displayName: string }>;
    lapsedCreators: Array<{ name: string; previousGross: number }>;
    /** Exactly one agent *rostered* on the account — see the route's note. */
    soloCreators: Array<{ name: string; gross: number; agentName: string }>;
    /** Earning creators whose coverage could not be read. `matched` false = the name is not on the roster. */
    unmeasuredCreators: Array<{ name: string; gross: number; matched: boolean }>;
  };
}

/** Opens an agent on the Payroll tab, so a name here is a way to that agent and not only a mention. */
const OpenAgentContext = createContext<((uid: string) => void) | null>(null);

function AgentName({ uid, name, className }: { uid: string; name: string; className?: string }) {
  const open = useContext(OpenAgentContext);
  if (!open) return <span className={className}>{name}</span>;
  return (
    <TextButton
      onPress={() => open(uid)}
      aria-label={`Open ${name} in Payroll`}
      className={cn(
        'max-w-full cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus',
        className,
      )}
    >
      {name}
    </TextButton>
  );
}

export default function AdminOverview({ month, onMonthChange, onOpenAgent }: {
  month: string;
  onMonthChange: (month: string) => void;
  onOpenAgent?: (uid: string) => void;
}) {
  const { data, loading, error, reload } = useAnalytics<OverviewResponse>(`/api/ca-salary/overview?month=${month}`);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Revenue and payroll</h2>
          <p className="text-sm tabular-nums text-muted">
            {data
              ? `${formatUsd(data.totals.gross)} earned across ${pluralise(data.totals.creatorCount, 'creator')}`
              : 'Where the month’s money came from, and what it cost to run'}
          </p>
        </div>
        <MonthPicker month={month} onChange={onMonthChange} earliest={SALARY_HISTORY_START_MONTH} />
      </div>

      {loading && (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the overview">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-80 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
        </div>
      )}
      {error && !loading && <LoadError message={error} onRetry={() => reload(true)} />}

      {data && !loading && (
        <OpenAgentContext.Provider value={onOpenAgent ?? null}>
          <Overview data={data} />
        </OpenAgentContext.Provider>
      )}
    </div>
  );
}

function Overview({ data }: { data: OverviewResponse }) {
  const { totals, agents, creators } = data;

  if (totals.agentCount === 0) {
    return (
      <PageEmptyState
        icon={Users}
        title="No chat agents found"
        description="Add users to the CA group in User Management to see them here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Headline data={data} />
      <ToCheck data={data} />
      {creators.length > 0 ? (
        <>
          <EarningsMatrix agents={agents} creators={creators} month={data.month} />
          <AgentProfitability agents={agents} totals={totals} />
          <CreatorLeaderboard creators={creators} totalGross={totals.gross} previousMonth={data.previousMonth} />
        </>
      ) : (
        <PageEmptyState
          icon={ReceiptText}
          title={`No sales recorded for ${formatMonthLabel(data.month)}`}
          description="Sales arrive from the OnlyMonster sync. If the month has started and this is still empty, check the OnlyMonster mapping on the Sales tab."
        />
      )}
    </div>
  );
}

/** Profit is taken on **net**: the platform's cut never reaches the agency. */
function Headline({ data }: { data: OverviewResponse }) {
  const { totals } = data;
  const share = totals.gross > 0 ? (totals.payroll / totals.gross) * 100 : null;

  return (
    <section className="grid grid-cols-2 gap-4 lg:grid-cols-3" aria-label="Month totals">
      <StatTile
        label={<>Revenue <BasisTag basis="gross" /></>}
        value={formatUsd(totals.gross)}
        hint={<Delta current={totals.gross} previous={totals.previousGross} month={data.previousMonth} />}
      />
      <StatTile
        label="Payroll cost"
        value={formatUsd(totals.payroll)}
        hint={`${formatUsd(totals.commission, { cents: false })} commission · ${formatUsd(totals.wage, { cents: false })} hourly`}
      />
      <StatTile
        label="Profit after pay"
        value={<span className={signedMoneyClass(totals.profit)}>{formatUsd(totals.profit)}</span>}
        hint={
          totals.net > 0
            ? `${((totals.profit / totals.net) * 100).toFixed(1)}% of ${formatUsd(totals.net, { cents: false })} net`
            : 'No net revenue yet'
        }
      />
      <StatTile
        label="Payroll share"
        value={share === null ? '—' : `${share.toFixed(1)}%`}
        hint={share === null ? 'No revenue yet' : 'of gross revenue'}
      />
      <StatTile label="Hours worked" value={formatHours(totals.hours)} hint={`${pluralise(totals.saleCount, 'sale')} recorded`} />
      <StatTile
        label="Agents earning"
        value={`${totals.earningAgentCount} of ${totals.agentCount}`}
        hint={totals.finalizedCount > 0 ? `${totals.finalizedCount} finalised` : 'None finalised'}
      />
    </section>
  );
}

/** A month-over-month movement, without a colour. No percentage against a previous figure of 0 or less. */
function Delta({ current, previous, month }: { current: number; previous: number | null; month: string }) {
  const label = formatMonthLabelShort(month);
  if (previous === null || previous <= 0) return <>{current > 0 ? `New since ${label}` : `Nothing in ${label}`}</>;

  const change = ((current - previous) / previous) * 100;
  if (Math.abs(change) < 0.5) return <>Level with {label}</>;
  const Icon = change < 0 ? TrendingDown : TrendingUp;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
      <Icon className="size-3 shrink-0" aria-hidden />
      {`${change < 0 ? '−' : '+'}${Math.abs(change).toFixed(1)}% on ${label}`}
    </span>
  );
}

// ─── What needs somebody to look ─────────────────────────────────────

/** `A, B, C and 2 more`, each named agent a way to their month. */
function AgentList({ people, max = 4 }: { people: Array<{ uid: string; name: string; detail?: string }>; max?: number }) {
  return (
    <>
      {people.slice(0, max).map((p, i) => (
        <span key={p.uid}>
          {i > 0 && ', '}
          <AgentName uid={p.uid} name={p.name} className="font-medium text-foreground" />
          {p.detail && ` (${p.detail})`}
        </span>
      ))}
      {people.length > max && `, and ${people.length - max} more`}
    </>
  );
}

function nameList(names: string[], max = 4): string {
  return names.slice(0, max).join(', ') + (names.length > max ? `, and ${names.length - max} more` : '');
}

/**
 * Each line names its rows rather than giving a count to go hunting for, and it
 * says plainly when there is nothing: a check that disappears when it passes
 * looks the same as one that never ran.
 */
function ToCheck({ data }: { data: OverviewResponse }) {
  const { attention, totals, agents, previousMonth } = data;
  const findings: Array<{ title: string; body: ReactNode }> = [];

  // Only agents with sales: one with none is already named by the no-sales line.
  const lossMaking = agents
    .filter(a => a.saleCount > 0 && a.net - a.salary < 0)
    .map(a => ({ uid: a.uid, name: a.displayName, profit: a.net - a.salary }))
    .sort((a, b) => a.profit - b.profit);

  if (totals.missingShiftDays > 0) {
    findings.push({
      title: `${pluralise(totals.missingShiftDays, 'day')} with sales but no shift`,
      body: (
        <>
          <AgentList
            people={agents
              .filter(a => a.missingShiftDays > 0)
              .map(a => ({ uid: a.uid, name: a.displayName, detail: pluralise(a.missingShiftDays, 'day') }))}
          />
          . Hours could not be worked out, so the hourly pay on those days is probably wrong.
        </>
      ),
    });
  }
  if (lossMaking.length > 0) {
    findings.push({
      title: `${pluralise(lossMaking.length, 'agent')} paid more than they brought in`,
      body: (
        <>
          <AgentList people={lossMaking.map(a => ({ ...a, detail: formatUsd(a.profit, { cents: false }) }))} />
          . Net revenue did not cover their pay this month.
        </>
      ),
    });
  }
  if (attention.agentsWithoutSales.length > 0) {
    findings.push({
      title: `${pluralise(attention.agentsWithoutSales.length, 'agent')} with no sales`,
      body: (
        <>
          <AgentList people={attention.agentsWithoutSales.map(a => ({ uid: a.uid, name: a.displayName }))} max={8} />
          . Either they did not work, or no single agent was on shift for their sales (unassigned sales are on the Sales tab).
        </>
      ),
    });
  }
  if (attention.soloCreators.length > 0) {
    findings.push({
      title: `${pluralise(attention.soloCreators.length, 'creator')} with only one agent rostered on them`,
      body: `${nameList(attention.soloCreators.map(c => `${c.name} (${c.agentName})`))}. An absence there has nobody to fall back on.`,
    });
  }
  if (attention.unmeasuredCreators.length > 0) {
    findings.push({
      title: `Coverage unknown for ${pluralise(attention.unmeasuredCreators.length, 'earning creator')}`,
      body: `${nameList(attention.unmeasuredCreators.map(c => c.name))}. ${
        attention.unmeasuredCreators.some(c => !c.matched)
          ? 'Some of these names do not match a creator on the roster, so sales and shifts cannot be joined.'
          : 'No shift this month records an assignment for them.'
      } The check for a single rostered agent skips them.`,
    });
  }
  if (attention.lapsedCreators.length > 0) {
    findings.push({
      title: `${pluralise(attention.lapsedCreators.length, 'creator')} earned in ${formatMonthLabelShort(previousMonth)} and nothing this month`,
      body: `${nameList(attention.lapsedCreators.map(c => `${c.name} (${formatUsdCompact(c.previousGross)})`))}.`,
    });
  }
  if (totals.overriddenDays > 0) {
    findings.push({
      title: `${pluralise(totals.overriddenDays, 'day')} edited by an administrator`,
      body: (
        <>
          <AgentList
            people={agents
              .filter(a => a.overriddenDays > 0)
              .map(a => ({ uid: a.uid, name: a.displayName, detail: pluralise(a.overriddenDays, 'day') }))}
          />
          . Those figures no longer follow from the sales and shifts behind them.
        </>
      ),
    });
  }

  if (findings.length === 0) {
    return (
      <Alert status="success">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Nothing to check</Alert.Title>
          <Alert.Description>
            Every agent has sales and covers their pay, every day with sales has a shift, and no creator is resting on a
            single agent.
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{pluralise(findings.length, 'thing')} to check</Alert.Title>
        <ul className="mt-2 flex flex-col gap-2.5 text-sm text-muted">
          {findings.map(finding => (
            <li key={finding.title}>
              <p className="font-medium text-foreground">{finding.title}</p>
              <p>{finding.body}</p>
            </li>
          ))}
        </ul>
      </Alert.Content>
    </Alert>
  );
}

// ─── The three tables ────────────────────────────────────────────────

function TableSection({ title, basis, note, children }: {
  title: string;
  basis?: 'gross';
  note?: ReactNode;
  children: (labelledBy: string) => ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={id} className="flex items-center gap-1.5 text-base font-medium">{title}{basis && <BasisTag basis={basis} />}</h3>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {children(id)}
    </section>
  );
}

function AgentCell({ agent, meta }: { agent: OverviewAgent; meta: string }) {
  return (
    <span className="relative flex items-center gap-2.5">
      <UserAvatar name={agent.displayName} photoURL={agent.photoURL} className="size-7 shrink-0 text-[10px]" />
      <span className="min-w-0">
        <AgentName uid={agent.uid} name={agent.displayName} className="block max-w-44 truncate font-medium" />
        <span className="block whitespace-nowrap text-xs text-muted">{meta}</span>
      </span>
    </span>
  );
}

/** The magnitude behind a row's name, against the largest figure in the table. */
function RowBar({ value, max }: { value: number; max: number }) {
  return (
    <span
      aria-hidden
      className={cn('absolute inset-y-1 left-1 rounded-md', value < 0 ? 'bg-danger-soft' : 'bg-accent-soft')}
      style={{ width: `calc(${(Math.abs(value) / max) * 100}% - 0.5rem)` }}
    />
  );
}

/**
 * Every agent's month split by creator, shaded on one scale across the whole
 * grid so a cell compares along its row and down its column. The agent column is
 * sticky because the grid scrolls sideways.
 */
function EarningsMatrix({ agents, creators, month }: {
  agents: OverviewAgent[];
  creators: OverviewCreator[];
  month: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const photoByName = useCreatorPhotos();

  const shown = showAll ? creators : creators.slice(0, DEFAULT_CREATOR_COLUMNS);
  const folded = creators.slice(shown.length);
  const foldedGross = (agent: OverviewAgent) => folded.reduce((sum, c) => sum + (agent.byCreator[c.name] ?? 0), 0);

  // The folded column shares the scale: it sums several creators, and pretending
  // otherwise would understate the tail.
  const scale = Math.max(
    ...agents.flatMap(a => [...shown.map(c => Math.abs(a.byCreator[c.name] ?? 0)), Math.abs(foldedGross(a))]),
  ) || 1;

  return (
    <TableSection
      title="Earnings by agent and creator"
      basis="gross"
      note={`${formatMonthLabel(month)}. Stronger shading is closer to the grid’s largest figure.`}
    >
      {id => (
        <>
          <PlainTable aria-labelledby={id} className="[&_td]:px-3 [&_thead_th]:px-3">
            <thead className="table__header">
              <tr>
                <th scope="col" className="table__column sticky left-0 z-10 bg-surface-secondary">Agent</th>
                {shown.map(creator => (
                  <th key={creator.name} scope="col" className="table__column" title={creator.name}>
                    <span className="flex items-center justify-end gap-1.5">
                      <CreatorAvatar name={creator.name} photoURL={photoByName.get(normalise(creator.name)) ?? null} className="size-5 text-[8px]" />
                      <span className="max-w-24 truncate">{creator.name}</span>
                    </span>
                  </th>
                ))}
                {folded.length > 0 && (
                  <th scope="col" className="table__column whitespace-nowrap text-right" title={folded.map(c => c.name).join(', ')}>
                    {folded.length} more
                  </th>
                )}
                <th scope="col" className="table__column text-right">Total</th>
              </tr>
            </thead>
            <tbody className="table__body">
              {agents.map(agent => {
                // Accounts the agent *works*, from the roster, not how many produced
                // sales. Cover is somebody else's account for a day, so it is separate.
                const meta =
                  (agent.accountCount === 0 ? 'No accounts' : pluralise(agent.accountCount, 'account')) +
                  (agent.coverAccountCount > 0 ? ` · +${agent.coverAccountCount} covered` : '') +
                  (agent.saleCount === 0 ? ' · no sales' : '');
                return (
                  <tr key={agent.uid} className="table__row">
                    <th scope="row" className="table__cell sticky left-0 z-10 bg-surface text-left font-normal">
                      <AgentCell agent={agent} meta={meta} />
                    </th>
                    {shown.map(c => <ShadedCell key={c.name} value={agent.byCreator[c.name]} scale={scale} />)}
                    {folded.length > 0 && <ShadedCell value={foldedGross(agent) || undefined} scale={scale} />}
                    <td className="table__cell whitespace-nowrap text-right font-medium tabular-nums">{formatUsd(agent.gross)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="text-right text-sm font-semibold tabular-nums">
                <th scope="row" className="sticky left-0 z-10 bg-surface-secondary px-4 py-3 text-left">All agents</th>
                {shown.map(c => <td key={c.name}>{formatUsdCompact(c.gross)}</td>)}
                {folded.length > 0 && <td>{formatUsdCompact(folded.reduce((sum, c) => sum + c.gross, 0))}</td>}
                <td>{formatUsd(agents.reduce((sum, a) => sum + a.gross, 0))}</td>
              </tr>
            </tfoot>
          </PlainTable>

          {creators.length > DEFAULT_CREATOR_COLUMNS && (
            <Button size="sm" variant="ghost" className="-ml-2 self-start" onPress={() => setShowAll(!showAll)}>
              {showAll ? `Show top ${DEFAULT_CREATOR_COLUMNS} only` : `Show all ${creators.length} creators`}
            </Button>
          )}
        </>
      )}
    </TableSection>
  );
}

/**
 * `undefined` and `0` are different facts: an agent who never touched this
 * creator gets a dash, one who netted out to zero (a sale fully reversed) gets
 * the figure. The figure is compact so ten columns fit; the exact one is the
 * title and the screen-reader text. A tint rather than a bar, because a bar in an
 * 80px column is a sliver.
 */
function ShadedCell({ value, scale }: { value: number | undefined; scale: number }) {
  if (value === undefined) {
    return <td className="table__cell text-right text-muted"><span aria-hidden>—</span><span className="sr-only">No earnings</span></td>;
  }
  const exact = formatUsd(value);
  // From 4%, so the smallest real figure still reads as present, to 28%, so the
  // text keeps its contrast on the strongest cell.
  const percent = value === 0 ? 0 : 4 + Math.min(1, Math.abs(value) / scale) * 24;
  return (
    <td
      className="table__cell whitespace-nowrap text-right tabular-nums"
      title={exact}
      style={percent > 0 ? { backgroundColor: `color-mix(in oklab, var(${value < 0 ? '--danger' : '--accent'}) ${percent}%, transparent)` } : undefined}
    >
      <span className={signedMoneyClass(value)} aria-hidden>{formatUsdCompact(value)}</span>
      <span className="sr-only">{exact}</span>
    </td>
  );
}

/** `12.3%` / `−4.0%`, or `—` when there is no revenue to take a share of. */
function formatMargin(profit: number, net: number): string {
  if (net <= 0) return '—';
  const pct = (profit / net) * 100;
  return `${pct < 0 ? '−' : ''}${Math.abs(pct).toFixed(1)}%`;
}

const PROFIT_COLUMNS: Array<{ label: string; hint: string; basis?: 'net' }> = [
  { label: 'Revenue', basis: 'net', hint: 'Net: gross less the platform deduction' },
  { label: 'Commission', hint: 'Commission on the agent’s net sales' },
  { label: 'Hourly pay', hint: 'Pay for the hours the agent was paid for' },
  { label: 'Profit', hint: 'Net revenue minus commission and hourly pay' },
  { label: 'Margin', hint: 'Profit as a share of net revenue' },
  { label: 'Per hour', hint: 'Profit divided by the hours the agent was paid for' },
];

/**
 * Profit is **net − salary**: both sides come off the same month result, so a
 * finalised month compares frozen revenue with frozen pay. `Per hour` is there
 * because $900 over 40 hours and $900 over 160 are not the same agent.
 */
function AgentProfitability({ agents, totals }: { agents: OverviewAgent[]; totals: OverviewResponse['totals'] }) {
  const rows = agents
    .map(agent => ({ agent, profit: Math.round((agent.net - agent.salary) * 100) / 100 }))
    .sort((a, b) => b.profit - a.profit);
  const max = Math.max(...rows.map(r => Math.abs(r.profit)), 1);
  const deduction = totals.deductionRate === null
    ? 'the platform deduction'
    : `the platform’s ${Number((totals.deductionRate * 100).toFixed(1))}%`;
  const cell = 'table__cell whitespace-nowrap text-right tabular-nums';

  return (
    <TableSection title="Profitability by agent" note={`Net revenue (gross less ${deduction}) minus everything the agent is paid.`}>
      {id => (
        <PlainTable aria-labelledby={id}>
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Agent</th>
              {PROFIT_COLUMNS.map(({ label, hint, basis }) => (
                <th key={label} scope="col" className="table__column whitespace-nowrap text-right">
                  {/* The hint explains the tag, so the tag's own title is muted. */}
                  <HintedLabel hint={hint} label={basis ? <>{label} <BasisTag basis={basis} note="" /></> : label} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="table__body">
            {rows.map(({ agent, profit }) => (
              <tr key={agent.uid} className="table__row">
                <th scope="row" className="table__cell relative text-left font-normal">
                  <RowBar value={profit} max={max} />
                  <AgentCell
                    agent={agent}
                    meta={(agent.hours > 0 ? formatHours(agent.hours) : 'No hours') + (agent.status === 'finalized' ? ' · finalised' : '')}
                  />
                </th>
                <td className={cn(cell, signedMoneyClass(agent.net))} title={`${formatUsd(agent.gross)} gross`}>{formatUsd(agent.net)}</td>
                <td className={cn(cell, 'text-muted')}>{formatUsd(agent.commission)}</td>
                <td className={cn(cell, 'text-muted')}>{formatUsd(agent.wage)}</td>
                <td className={cn(cell, 'font-medium', signedMoneyClass(profit))}>{formatUsd(profit)}</td>
                <td className={cn(cell, 'text-muted')}>{formatMargin(profit, agent.net)}</td>
                <td className={cn(cell, 'text-muted')}>{agent.hours > 0 ? `${formatUsd(profit / agent.hours)}/h` : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-right text-sm font-semibold tabular-nums [&_td]:whitespace-nowrap [&_td]:px-4">
              <th scope="row" className="px-4 py-3 text-left">All agents</th>
              <td className={signedMoneyClass(totals.net)}>{formatUsd(totals.net)}</td>
              <td>{formatUsd(totals.commission)}</td>
              <td>{formatUsd(totals.wage)}</td>
              <td className={signedMoneyClass(totals.profit)}>{formatUsd(totals.profit)}</td>
              <td>{formatMargin(totals.profit, totals.net)}</td>
              <td>{totals.hours > 0 ? `${formatUsd(totals.profit / totals.hours)}/h` : '—'}</td>
            </tr>
          </tfoot>
        </PlainTable>
      )}
    </TableSection>
  );
}

/**
 * Creators ranked by what they brought in. `Sellers` (who recorded a sale) and
 * `Cover` (who is rostered) are two columns because they disagree all the time:
 * a lone seller is routine, a lone rostered agent is what an absence breaks.
 */
function CreatorLeaderboard({ creators, totalGross, previousMonth }: {
  creators: OverviewCreator[];
  totalGross: number;
  previousMonth: string;
}) {
  const photoByName = useCreatorPhotos();
  const max = Math.max(...creators.map(c => Math.abs(c.gross)), 1);
  const topThree = creators.slice(0, 3).reduce((sum, c) => sum + c.gross, 0);
  const cell = 'table__cell whitespace-nowrap text-right tabular-nums';

  return (
    <TableSection
      title="Creators by revenue"
      note={totalGross > 0 && creators.length >= 3 && (
        <>Top three carry <span className="tabular-nums text-foreground">{((topThree / totalGross) * 100).toFixed(0)}%</span> of the month</>
      )}
    >
      {id => (
        <PlainTable aria-labelledby={id}>
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Creator</th>
              <th scope="col" className="table__column text-right"><BasisTag basis="gross" /></th>
              <th scope="col" className="table__column text-right">Share</th>
              <th scope="col" className="table__column text-right">Sales</th>
              <th scope="col" className="table__column text-right">
                <HintedLabel label="Sellers" hint="Agents who recorded a sale on this creator this month" />
              </th>
              <th scope="col" className="table__column text-right">
                <HintedLabel label="Cover" hint="Agents rostered onto this creator this month. A dash means no shift records an assignment." />
              </th>
              <th scope="col" className="table__column whitespace-nowrap text-right">vs {formatMonthLabelShort(previousMonth)}</th>
            </tr>
          </thead>
          <tbody className="table__body">
            {creators.map(creator => (
              <tr key={creator.name} className="table__row">
                <th scope="row" className="table__cell relative text-left font-normal">
                  <RowBar value={creator.gross} max={max} />
                  <span className="relative flex items-center gap-2.5">
                    <CreatorAvatar name={creator.name} photoURL={photoByName.get(normalise(creator.name)) ?? null} className="size-6 text-[10px]" />
                    <span className="max-w-52 truncate font-medium">{creator.name}</span>
                    {/* `null` is unknown, so it earns no chip; those are named under "to check". */}
                    {creator.assignedAgentCount === 1 && creator.gross > 0 && (
                      <Chip size="sm" variant="soft" color="warning" className="shrink-0">
                        Sole cover<span className="sr-only">: only one agent is rostered on this account this month</span>
                      </Chip>
                    )}
                  </span>
                </th>
                <td className={cn(cell, signedMoneyClass(creator.gross))}>{formatUsd(creator.gross)}</td>
                <td className={cn(cell, 'text-muted')}>{(totalGross > 0 ? (creator.gross / totalGross) * 100 : 0).toFixed(1)}%</td>
                <td className={cn(cell, 'text-muted')}>{creator.count}</td>
                <td className={cn(cell, 'text-muted')}>{creator.agentCount}</td>
                <td className={cn(cell, creator.assignedAgentCount === 1 ? 'text-warning' : 'text-muted')}>{creator.assignedAgentCount ?? '—'}</td>
                <td className={cn(cell, 'text-xs text-muted')}>
                  <Delta current={creator.gross} previous={creator.previousGross} month={previousMonth} />
                </td>
              </tr>
            ))}
          </tbody>
        </PlainTable>
      )}
    </TableSection>
  );
}

// ─── Creator photos ──────────────────────────────────────────────────

/** Fold a creator name for matching. */
function normalise(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Stage name → profile picture, for the creators this month's sales name.
 *
 * Sales carry a creator **name** typed into the export, not a creator id, so
 * the roster is joined on the folded name. A name that matches nothing still
 * renders — `CreatorAvatar` falls back to initials on a colour hashed from that
 * same string (rule 7), so an unrecognised creator looks like a creator rather
 * than like a rendering failure. The roster itself costs nothing here:
 * `useCreatorMap` is a module-level shared store the rest of the page is already
 * reading.
 */
function useCreatorPhotos(): Map<string, string | null> {
  // The full index, archived creators included — last month's sales can name one.
  const creators = useCreatorMap();
  return useMemo(() => {
    const out = new Map<string, string | null>();
    for (const creator of creators.values()) {
      if (creator.isSubAccount) continue;
      out.set(normalise(creator.stageName), creator.photoThumb ?? creator.photoURL ?? null);
    }
    return out;
  }, [creators]);
}
