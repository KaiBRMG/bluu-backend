'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Alert, Button, Card, Description, InputGroup, Label, Radio, RadioGroup, Skeleton, TextField, toast } from '@heroui/react';
import type { RatesImpactMonth } from '@/app/api/ca-salary/config/route';
import { Fact } from '@/components/analytics/analyticsUi';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { ApiError, useAuthFetch } from '@/hooks/useAuthFetch';
import { useUserData } from '@/hooks/useUserData';
import { formatMonthLabel } from '@/lib/salary/salaryDate';
import { hourlyRateFor, round2, tierPercentFor } from '@/lib/salary/salaryEngine';
import { formatPercent, formatRelative, formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import type { SalaryConfig, WageRateBasis } from '@/lib/salary/salaryTypes';

/**
 * The rate tables. Editable without a deploy on purpose: the desktop renderer can
 * be weeks old, so anything that decides a figure is read over HTTP (rule 9c). A
 * tier change silently restates every open month, which is why this takes the
 * admin claim and why the warning is permanent.
 *
 * Nothing is live-saved: the whole form commits at once, so a half-configured
 * ladder can never be what an agent's dashboard reads. **Saving is a two-step
 * confirm with the real impact**: the draft goes to the server as a dry run
 * (`PUT ?preview=1`), which prices every open month under both tables.
 */

/** Problems the server would refuse, caught while typing rather than on save. */
function findProblems(draft: SalaryConfig): string[] {
  const problems: string[] = [];
  const seen = new Set<number>();
  for (const [i, t] of draft.commissionTiers.entries()) {
    if (!Number.isFinite(t.minGross) || t.minGross < 0) problems.push(`Tier ${i + 1} needs a threshold of $0 or more.`);
    if (!Number.isFinite(t.percent) || t.percent < 0 || t.percent > 100) problems.push(`Tier ${i + 1} needs a rate between 0% and 100%.`);
    if (seen.has(t.minGross)) problems.push(`Two tiers start at ${formatUsd(t.minGross, { cents: false })}. Thresholds must be distinct.`);
    seen.add(t.minGross);
  }
  const sorted = [...draft.commissionTiers].sort((a, b) => a.minGross - b.minGross);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].percent <= sorted[i - 1].percent) {
      problems.push(
        `The tier from ${formatUsd(sorted[i].minGross, { cents: false })} pays ${formatPercent(sorted[i].percent)}, no more than the tier below it. Selling more would not earn more.`,
      );
    }
  }
  if (!Number.isFinite(draft.deductionRate)) problems.push('The platform deduction needs a number.');
  if (!Number.isFinite(draft.graceMinutes)) problems.push('The grace period needs a number.');
  if (!Number.isFinite(draft.defaultShiftHours)) problems.push('The default shift length needs a number.');
  return problems;
}

const WAGE_TIER_COUNTS = [1, 2, 3, 4, 5, 6];

const WAGE_BASIS: Array<{ value: WageRateBasis; title: string; detail: string }> = [
  {
    value: 'per-shift',
    title: 'Rate each shift on its own accounts',
    detail: 'A 3-account shift pays the 3-account rate; a 2-account overtime shift pays the 2-account rate.',
  },
  {
    value: 'per-day',
    title: 'Rate every hour on the day’s total accounts',
    detail: 'All five accounts count toward one rate, applied to every hour worked that day. Pays materially more.',
  },
];

/** Only the editable fields; the audit stamp is the server's. */
const configBody = ({ deductionRate, commissionTiers, wageTiers, graceMinutes, defaultShiftHours, wageRateBasis }: SalaryConfig) =>
  JSON.stringify({ deductionRate, commissionTiers, wageTiers, graceMinutes, defaultShiftHours, wageRateBasis });

const failure = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Could not reach the server. Check your connection and try again.';

export default function AdminRates() {
  const authFetch = useAuthFetch();
  const { userData } = useUserData();
  const isAdmin = userData?.groups?.includes('admin') === true || userData?.role === 'admin';

  const [config, setConfig] = useState<SalaryConfig | null>(null);
  const [draft, setDraft] = useState<SalaryConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  /** Set while the confirm is open. */
  const [impact, setImpact] = useState<RatesImpactMonth[] | null>(null);

  const load = useCallback(
    () =>
      (authFetch('/api/ca-salary/config') as Promise<{ config: SalaryConfig }>).then(
        body => {
          setConfig(body.config);
          setDraft(body.config);
          setError(null);
        },
        err => setError(err instanceof Error ? err.message : 'Could not load rates'),
      ),
    [authFetch],
  );
  useEffect(() => { void load(); }, [load]);

  if (!draft || !config) {
    return error ? <LoadError message={error} onRetry={load} /> : (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading rates">
        <Skeleton className="h-20 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    );
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(config);
  const problems = findProblems(draft);
  const patch = (changes: Partial<SalaryConfig>) => setDraft({ ...draft, ...changes });
  const setTier = (index: number, changes: Partial<SalaryConfig['commissionTiers'][number]>) =>
    patch({ commissionTiers: draft.commissionTiers.map((tier, i) => (i === index ? { ...tier, ...changes } : tier)) });

  /** Step one: price the draft against every open month, write nothing. */
  const preview = async () => {
    setBusy('preview');
    setError(null);
    try {
      const result = (await authFetch('/api/ca-salary/config?preview=1', { method: 'PUT', body: configBody(draft) })) as { months: RatesImpactMonth[] };
      setImpact(result.months);
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const saved = (await authFetch('/api/ca-salary/config', { method: 'PUT', body: configBody(draft) })) as { config: SalaryConfig };
      setConfig(saved.config);
      setDraft(saved.config);
      setImpact(null);
      toast.success('Rates saved', { description: 'Open months now use them.' });
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>A change here recalculates every open month, for every agent</Alert.Title>
          <Alert.Description>
            That includes months already shown to people. Finalised months keep the figures they were frozen at.
            {config.updatedAt && ` Rates last changed ${formatRelative(config.updatedAt)}.`}
            {!isAdmin && ' Only an administrator can change them.'}
          </Alert.Description>
        </Alert.Content>
      </Alert>

      <Section
        title="Commission tiers"
        note="The rate an agent earns on a day’s net, chosen by their month-to-date gross. The day a threshold is crossed takes the new rate and keeps it for the rest of the month; earlier days are never restated."
      >
        <ul className="flex flex-col gap-3">
          {draft.commissionTiers.map((tier, index) => (
            <li key={index} className="flex flex-wrap items-end gap-3">
              <NumberInput
                label="From" prefix="$" min={0} step={100} className="w-36"
                value={tier.minGross} isDisabled={!isAdmin || index === 0}
                onChange={minGross => setTier(index, { minGross })}
              />
              <NumberInput
                label="Rate" suffix="%" min={0} max={100} step={0.5} className="w-28"
                value={tier.percent} isDisabled={!isAdmin}
                onChange={percent => setTier(index, { percent })}
              />
              {index === 0 ? (
                <span className="pb-2 text-sm text-muted">Opening rate, always from $0</span>
              ) : isAdmin && (
                <Button
                  isIconOnly variant="ghost" className="text-muted"
                  aria-label={`Remove the ${tier.percent}% tier`}
                  onPress={() => patch({ commissionTiers: draft.commissionTiers.filter((_, i) => i !== index) })}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {isAdmin && (
          <Button
            size="sm" variant="secondary" className="self-start"
            onPress={() => {
              const last = draft.commissionTiers[draft.commissionTiers.length - 1];
              patch({ commissionTiers: [...draft.commissionTiers, { minGross: last.minGross + 4000, percent: last.percent + 1 }] });
            }}
          >
            <Plus className="size-3.5" aria-hidden /> Add tier
          </Button>
        )}
      </Section>

      <Section title="Hourly rates" note="Paid per hour, by the number of creator accounts worked. A count above the highest tier pays the highest rate.">
        <div className="flex flex-wrap gap-3">
          {WAGE_TIER_COUNTS.map(count => (
            <NumberInput
              key={count} label={pluralise(count, 'account')} prefix="$" min={0} step={0.5} placeholder="—" className="w-28"
              value={draft.wageTiers[count] ?? NaN} isDisabled={!isAdmin}
              onChange={rate => {
                const next = { ...draft.wageTiers };
                // An empty box means no tier for that count.
                if (Number.isNaN(rate)) delete next[count];
                else next[count] = rate;
                patch({ wageTiers: next });
              }}
            />
          ))}
        </div>
        <RadioGroup
          variant="secondary" isDisabled={!isAdmin}
          value={draft.wageRateBasis}
          onChange={value => patch({ wageRateBasis: value as WageRateBasis })}
        >
          <Label>When an agent works more than one shift in a day</Label>
          <Description>A regular shift plus overtime, typically. This decides which account count sets the rate.</Description>
          {WAGE_BASIS.map(option => (
            <Radio key={option.value} value={option.value}>
              <Radio.Content>
                <Radio.Control><Radio.Indicator /></Radio.Control>
                {option.title}
              </Radio.Content>
              <Description>{option.detail}</Description>
            </Radio>
          ))}
        </RadioGroup>
      </Section>

      <Section title="Hours and deduction">
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberInput
            label="Platform deduction" suffix="%" min={0} max={99} step={1} help="Commission is earned on what is left"
            value={Math.round(draft.deductionRate * 100)} isDisabled={!isAdmin}
            onChange={percent => patch({ deductionRate: percent / 100 })}
          />
          <NumberInput
            label="Grace period" suffix="min" min={0} max={120} step={5} help="Added to every worked shift, capped at its length"
            value={draft.graceMinutes} isDisabled={!isAdmin}
            onChange={graceMinutes => patch({ graceMinutes })}
          />
          <NumberInput
            label="Default shift length" suffix="hrs" min={1} max={24} step={0.5} help="Used when a shift has no scheduled length"
            value={draft.defaultShiftHours} isDisabled={!isAdmin}
            onChange={defaultShiftHours => patch({ defaultShiftHours })}
          />
        </div>
      </Section>

      {problems.length === 0 && <WorkedExample config={draft} />}

      {isAdmin && (
        <div className="sticky -bottom-6 z-10 -mb-6 flex flex-col gap-3 border-t border-separator bg-background py-4">
          {problems.length > 0 && (
            <ul role="alert" className="flex flex-col gap-1 text-sm text-danger-soft-foreground">
              {[...new Set(problems)].map(problem => <li key={problem}>{problem}</li>)}
            </ul>
          )}
          {error && !impact && <p role="alert" className="text-sm text-danger-soft-foreground">{error}</p>}
          <div className="flex items-center gap-2">
            <Button onPress={() => void preview()} isPending={busy === 'preview'} isDisabled={!dirty || problems.length > 0}>
              {busy === 'preview' ? 'Checking open months…' : 'Review and save'}
            </Button>
            {dirty ? (
              <Button variant="tertiary" onPress={() => { setDraft(config); setError(null); }} isDisabled={busy !== null}>Discard changes</Button>
            ) : (
              <span className="text-sm text-muted">No unsaved changes</span>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={impact !== null}
        status="warning"
        title="Save these rates?"
        body={
          <div className="flex flex-col gap-4">
            <p>
              Every open month is recalculated straight away, including figures agents can already see. Finalised months keep what
              they were frozen at.
            </p>
            {impact && <ImpactSummary months={impact} />}
            {error && <p role="alert" className="text-danger-soft-foreground">{error}</p>}
          </div>
        }
        cancelLabel="Keep editing"
        confirmLabel="Save rates"
        confirmVariant="primary"
        pending={busy === 'save'}
        onCancel={() => { setImpact(null); setError(null); }}
        onConfirm={() => void save()}
      />
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <Card className="gap-5">
      <div>
        <h2 className="text-base font-medium">{title}</h2>
        {note && <p className="max-w-prose text-sm text-muted">{note}</p>}
      </div>
      {children}
    </Card>
  );
}

/** A number kept as typed, so clearing the box to retype it never turns into a 0. Empty is `NaN`. */
function NumberInput({ label, value, onChange, prefix, suffix, help, min, max, step, placeholder, isDisabled, className }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  prefix?: string;
  suffix?: string;
  help?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  isDisabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState('');
  const parse = (t: string) => (t.trim() === '' ? NaN : Number(t));
  // The typed text wins while it still means the value; a change from outside (Discard) replaces it.
  const shown = Object.is(parse(text), value) ? text : Number.isNaN(value) ? '' : String(value);
  return (
    <TextField type="number" className={className} value={shown} onChange={t => { setText(t); onChange(parse(t)); }} isDisabled={isDisabled}>
      <Label>{label}</Label>
      <InputGroup variant="secondary">
        {prefix && <InputGroup.Prefix className="text-muted">{prefix}</InputGroup.Prefix>}
        <InputGroup.Input min={min} max={max} step={step} placeholder={placeholder} className="tabular-nums" />
        {suffix && <InputGroup.Suffix className="text-muted">{suffix}</InputGroup.Suffix>}
      </InputGroup>
      {help && <Description>{help}</Description>}
    </TextField>
  );
}

/** Payroll before and after, per open month, and the agents who move most. */
function ImpactSummary({ months }: { months: RatesImpactMonth[] }) {
  const open = months.filter(m => m.openAgents > 0);
  if (open.length === 0) return <p>Every recent month is finalised, so nothing already calculated changes.</p>;
  return open.map(m => {
    const delta = round2(m.payrollAfter - m.payrollBefore);
    const tierMoves = m.changed.filter(c => c.tierAfter !== c.tierBefore).length;
    return (
      <section key={m.month} className="flex flex-col gap-1">
        <h3 className="font-medium text-foreground">
          {formatMonthLabel(m.month)}<span className="font-normal text-muted"> · {pluralise(m.openAgents, 'open agent')}</span>
        </h3>
        <p>
          Payroll <span className="tabular-nums">{formatUsd(m.payrollBefore)}</span> →{' '}
          <span className="font-semibold tabular-nums text-foreground">{formatUsd(m.payrollAfter)}</span>{' '}
          ({delta === 0 ? 'no change' : `${delta > 0 ? '+' : '−'}${formatUsd(Math.abs(delta))}`})
          {m.changed.length > 0 && ` · ${pluralise(m.changed.length, 'agent')} change`}
          {tierMoves > 0 && `, ${tierMoves} move tier`}
        </p>
        {m.changed.length > 0 && (
          <ul className="flex max-h-36 flex-col gap-0.5 overflow-y-auto text-xs">
            {m.changed.slice(0, 12).map(c => (
              <li key={c.uid} className="flex justify-between gap-3">
                <span className="truncate text-foreground">{c.displayName}</span>
                <span className="shrink-0 tabular-nums">
                  {formatUsd(c.before)} → {formatUsd(c.after)}
                  {c.tierAfter !== c.tierBefore && ` · ${formatPercent(c.tierBefore)} → ${formatPercent(c.tierAfter)}`}
                </span>
              </li>
            ))}
            {m.changed.length > 12 && <li>and {m.changed.length - 12} more</li>}
          </ul>
        )}
      </section>
    );
  });
}

const EXAMPLE = { gross: 500, monthToDate: 5000, hours: 8, accounts: 3 };

/**
 * A concrete day priced by the draft, so the effect of an edit is visible. The
 * engine's own lookups, so it cannot drift from what is actually paid.
 */
function WorkedExample({ config }: { config: SalaryConfig }) {
  const percent = tierPercentFor(EXAMPLE.monthToDate, config);
  const commission = EXAMPLE.gross * (1 - config.deductionRate) * (percent / 100);
  const rate = hourlyRateFor(EXAMPLE.accounts, config);
  const wage = EXAMPLE.hours * rate;
  return (
    <Section
      title="What this means"
      note={`An agent ${formatUsd(EXAMPLE.monthToDate, { cents: false })} into their month, selling ${formatUsd(EXAMPLE.gross, { cents: false })} on an ${EXAMPLE.hours}-hour shift across ${EXAMPLE.accounts} accounts:`}
    >
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        <Fact label={`Commission at ${percent}%`} value={formatUsd(commission)} />
        <Fact label={`Hourly pay at ${formatUsd(rate)}/hr`} value={formatUsd(wage)} />
        <Fact label="That day’s salary" value={formatUsd(commission + wage)} />
      </dl>
    </Section>
  );
}
