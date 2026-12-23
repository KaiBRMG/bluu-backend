'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Pencil, RotateCcw } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert, Button, Chip, Description, Input, Label, Skeleton, TextField, toast } from '@heroui/react';
import { AttrChip, Fact, KpiTile, ReportSection, fanReportHref } from '@/components/analytics/analyticsUi';
import { LoadError } from '@/components/states/LoadError';
import { SaleKindLegend } from '@/components/analytics/SalesBoard';
import { STATUS_CHIP } from '@/components/campaign/entryModel';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { usePageTitle } from '@/components/frame/PageTitleContext';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { daysAgo, formatCount } from '@/lib/analytics/analyticsFormat';
import type { FanCustomItem, FanReport } from '@/lib/analytics/analyticsTypes';
import { SALE_KIND_COLORS, SEQUENTIAL_COLOR } from '@/lib/analytics/chartColors';
import { TYPE_LABELS, type CRStatus } from '@/lib/campaignTracking';
import { FAN_NAME_MAX, FAN_NAME_SOURCE_LABEL, FAN_PLATFORM_LABEL, cleanFanName } from '@/lib/fans/fanIdentity';
import { SALES_CUTOVER_AT } from '@/lib/salary/salaryConstants';
import { formatMonthLabelShort } from '@/lib/salary/salaryDate';
import { formatSaleDateTime, formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import { saleTypeLabel } from '@/lib/salary/saleTypes';

/**
 * One fan, everything known — `/ca-portal/fan-analytics/[fanKey]`.
 *
 * Reads as the questions someone brings to a fan: who is this (and is that
 * really their name), what are they worth, what do they order and do they owe
 * us, and then the record. The name is the one thing on the page the reader can
 * change, and it changes everywhere the fan appears.
 */

const SUB_TYPE: Record<string, string> = {
  new_subscriber: 'New subscriber',
  returning_subscriber: 'Returning subscriber',
  new_subscriber_trial: 'Free trial',
};
const USUAL = { tips: 'mostly tips', ppv: 'mostly PPVs', mixed: 'tips and PPVs' } as const;
const PURCHASES_SHOWN = 25;
const MONTHS_SHOWN = 18;
const LINK = 'rounded-sm underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-focus';

const typeLabel = (type: string) => (TYPE_LABELS as Record<string, string>)[type] ?? type;
const reason = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export function FanReportView({ fanKey }: { fanKey: string }) {
  const router = useRouter();
  const { data, loading, error, reload } = useAnalytics<FanReport | { movedTo: string }>(`/api/fans/${encodeURIComponent(fanKey)}`);
  const movedTo = data && 'movedTo' in data ? data.movedTo : null;
  const report = data && !('movedTo' in data) && data.fanKey === fanKey ? data : null;

  // The fan's name is the page title (the frame's header). Set here, once, from
  // the page's own state: a child setting it too would be overwritten by this
  // component's cleanup order.
  const notFound = !!error && !report && error.toLowerCase().includes('not found');
  usePageTitle({
    record: report ? (report.name ?? report.fanId ?? (report.handle ? `@${report.handle}` : report.fanKey)) : notFound ? 'Fan not found' : null,
  });

  // A handle-only fan that has been linked now lives under their id.
  useEffect(() => {
    if (movedTo) router.replace(fanReportHref(movedTo));
  }, [movedTo, router]);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/ca-portal/fan-analytics" prefetch={false} className={`inline-flex w-fit items-center gap-1 text-sm text-muted ${LINK}`}>
        <ArrowLeft className="size-4" aria-hidden /> Fan Analytics
      </Link>

      {report ? (
        <ReportBody report={report} onChanged={() => void reload(true)} />
      ) : notFound ? (
        <PageEmptyState title="Fan not found" description="There is no fan with this id among the creators you can see." />
      ) : error && !loading ? (
        <LoadError message={error} onRetry={() => reload(true)} />
      ) : (
        <FanReportSkeleton />
      )}
    </div>
  );
}

export function FanReportSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the fan">
      <Skeleton className="h-9 w-96 max-w-full rounded-lg" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-72 rounded-3xl xl:col-span-2" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    </div>
  );
}

function ReportBody({ report, onChanged }: { report: FanReport; onChanged: () => void }) {
  const { timezone } = useViewerTimezone();
  const { spend, customs } = report;
  const topType = customs.byType[0];
  const onOnlyFans = report.platform === 'onlyfans';

  const spendMeta = spend.lifetime > 0
    ? `${formatUsd(spend.ppv)} PPV · ${formatUsd(spend.tips)} tips`
    : report.fanId ? 'No purchases on record'
    : onOnlyFans ? 'Not matched to sales'
    : `No sales tracked on ${FAN_PLATFORM_LABEL[report.platform]}`;
  const owed = [
    customs.outstanding.count > 0 && pluralise(customs.outstanding.count, 'unpaid custom'),
    customs.abandoned.count > 0 && `${customs.abandoned.count} abandoned`,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <FanHeader report={report} onChanged={onChanged} />

      {/* Only an OnlyFans handle can be matched to an id; another platform's fan has no sales here at all. */}
      {onOnlyFans && report.handle && !report.fanId && <UnmatchedNotice report={report} onLinked={onChanged} />}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label="Lifetime spend" basis="gross" value={formatUsd(spend.lifetime)} meta={spendMeta} />
        <KpiTile label="Last purchase" value={spend.lastPurchaseAt ? daysAgo(spend.lastPurchaseAt) : '—'} meta={spend.usual ? `Buys ${USUAL[spend.usual]}` : undefined} />
        <KpiTile
          label="Customs ordered"
          value={formatCount(customs.total)}
          meta={topType ? `Mostly ${typeLabel(topType.type)} · ${topType.count} of ${customs.total}` : 'None yet'}
        />
        <KpiTile
          label="Owed on customs"
          value={formatUsd(customs.outstanding.amount)}
          meta={owed || (customs.total > 0 ? 'Every custom is settled' : undefined)}
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-2">
          {report.fanId && <Spend report={report} />}
          <Customs report={report} timezone={timezone} />
          {report.fanId && <Purchases report={report} timezone={timezone} />}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <NamesOnCustoms report={report} />
          <EarnedBy report={report} />
          {report.fanId && <Acquisition report={report} />}
          <Subscriptions report={report} timezone={timezone} />
        </div>
      </div>
    </>
  );
}

// ─── The name, where it came from, and the edit ──────────────────────

function FanHeader({ report, onChanged }: { report: FanReport; onChanged: () => void }) {
  const authFetch = useAuthFetch();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const creators = useMemo(
    () => [...new Set([...report.spend.byCreator, ...report.customs.items].flatMap(c => c.creatorId || []))],
    [report],
  );

  const save = async (name: string | null) => {
    setSaving(true);
    try {
      await authFetch(`/api/fans/${encodeURIComponent(report.fanKey)}/name`, { method: 'PUT', body: JSON.stringify({ name }) });
      toast.success(name === null ? 'Back to the automatic name' : `Fan renamed to ${name}`, {
        description: 'Updated on their sales and analytics too.',
      });
      setDraft(null);
      onChanged();
    } catch (err) {
      toast.danger(reason(err, 'Could not save the name'));
    } finally {
      setSaving(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = cleanFanName(draft ?? '');
    if (!name) return;
    if (name === report.name) setDraft(null);
    else void save(name);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
        {report.fanId && <span className="font-mono text-xs text-foreground">{report.fanId}</span>}
        {report.platform !== 'onlyfans' && <AttrChip>{FAN_PLATFORM_LABEL[report.platform]}</AttrChip>}
        {report.handle && <span className="font-mono text-xs text-foreground">@{report.handle}</span>}
        {report.handles.length > 0 && <span>also @{report.handles.join(', @')}</span>}
        <a href={report.profileLink} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 ${LINK}`}>
          {FAN_PLATFORM_LABEL[report.platform]} profile <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {report.isStacker && <AttrChip>Stacker</AttrChip>}
        {creators.map(id => <CreatorChip key={id} creatorId={id} size="xs" />)}
      </div>

      {draft === null ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button size="sm" variant="secondary" onPress={() => setDraft(report.name ?? '')}>
            <Pencil className="size-3.5" aria-hidden /> {report.name ? 'Rename' : 'Name this fan'}
          </Button>
          <NameSource report={report} onRevert={() => void save(null)} saving={saving} />
        </div>
      ) : (
        <form onSubmit={submit} onKeyDown={e => { if (e.key === 'Escape' && !saving) setDraft(null); }} className="flex flex-wrap items-end gap-2">
          <TextField value={draft} onChange={setDraft} maxLength={FAN_NAME_MAX} isDisabled={saving} autoFocus className="w-96 max-w-full">
            <Label>Fan name</Label>
            <Input placeholder="What the team calls this fan" onFocus={e => e.currentTarget.select()} />
            <Description>A name set here stays until you revert it.</Description>
          </TextField>
          <div className="flex gap-2 pb-5">
            <Button type="submit" isPending={saving} isDisabled={!cleanFanName(draft)}>Save name</Button>
            <Button variant="tertiary" isDisabled={saving} onPress={() => setDraft(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Where the name came from, in words, and the way back from a manual one. */
function NameSource({ report, onRevert, saving }: { report: FanReport; onRevert: () => void; saving: boolean }) {
  const { nameSource, customsVote: vote, manual, automatic } = report;
  if (!nameSource) {
    return <p className="text-sm text-muted">No name yet. Every sale, custom and report will use the one you give.</p>;
  }
  if (nameSource === 'manual') {
    const at = manual?.at ? new Date(manual.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
    return (
      <>
        <p className="text-sm text-muted">Set manually by {manual?.by ?? 'someone'}{at && `, ${at}`}</p>
        <Button size="sm" variant="ghost" isDisabled={saving} onPress={onRevert}>
          <RotateCcw className="size-3.5" aria-hidden />
          {automatic.name && automatic.source
            ? `Revert to “${automatic.name}” (${FAN_NAME_SOURCE_LABEL[automatic.source].toLowerCase()})`
            : 'Revert (no automatic name, the id will show)'}
        </Button>
      </>
    );
  }
  const why = nameSource !== 'customs' ? 'The name OnlyFans showed when the fan was synced.'
    : !vote ? 'The name staff use on their customs.'
    : vote.votes > 1 ? `Used on ${vote.votes} of ${pluralise(vote.total, 'custom')}.`
    : vote.total > 1 ? 'No name repeats across their customs, so the most recent one is used.'
    : 'The name on their custom.';
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
      <AttrChip>{FAN_NAME_SOURCE_LABEL[nameSource]}</AttrChip>
      {why} Updates on its own until someone renames them.
    </p>
  );
}

/** A fan known only by handle: their customs can't meet their sales until linked. */
function UnmatchedNotice({ report, onLinked }: { report: FanReport; onLinked: () => void }) {
  const authFetch = useAuthFetch();
  const router = useRouter();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  const link = async (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setSaving(true);
    try {
      const res = (await authFetch(`/api/fans/${encodeURIComponent(report.fanKey)}/link`, {
        method: 'POST',
        body: JSON.stringify({ fanId: value.trim() }),
      })) as { fanKey: string };
      toast.success('Fan linked to their OnlyFans id', { description: 'Their customs now sit with their sales.' });
      router.replace(fanReportHref(res.fanKey));
      onLinked();
    } catch (err) {
      toast.danger(reason(err, 'Could not link this fan'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Known by handle only</Alert.Title>
        <Alert.Description className="max-w-prose">
          Their customs used a link to onlyfans.com/{report.handle}, which has no OnlyFans id in it, so their purchases can&apos;t be matched here.{' '}
          {report.canLink
            ? 'Open their profile, copy the id (the number in a link like onlyfans.com/u123456) and link it.'
            : 'A CA admin can link them to their OnlyFans id.'}
        </Alert.Description>
        {report.canLink && (
          <form onSubmit={link} className="mt-3 flex flex-wrap items-center gap-2">
            <TextField aria-label="OnlyFans id or profile link" value={value} onChange={setValue} isDisabled={saving} className="w-80 max-w-full">
              <Input placeholder="598208266 or onlyfans.com/u598208266" />
            </TextField>
            <Button type="submit" variant="secondary" isPending={saving} isDisabled={!value.trim()}>Link OnlyFans id</Button>
          </form>
        )}
      </Alert.Content>
    </Alert>
  );
}

// ─── Spend ───────────────────────────────────────────────────────────

function Spend({ report }: { report: FanReport }) {
  const { byCreator, lifetime } = report.spend;
  const monthly = report.spend.monthly.slice(-MONTHS_SHOWN).map(m => ({ ...m, label: formatMonthLabelShort(m.month) }));
  return (
    <ReportSection title="Spend by month" basis="gross" action={monthly.length > 0 && <SaleKindLegend />}>
      {monthly.length === 0 ? (
        <p className="text-sm text-muted">No purchases on record.</p>
      ) : (
        <>
          <ChartFrame label="Spend per month, PPV and tips, gross" className="h-52">
            <BarChart data={monthly} margin={{ left: 4, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis {...AXIS} dataKey="label" minTickGap={12} />
              <YAxis {...AXIS} width={56} tickFormatter={v => `$${formatCount(Number(v))}`} />
              <Tooltip content={props => <ChartTooltip {...props} formatValue={formatUsd} />} />
              <Bar dataKey="tips" name="Tips" stackId="k" maxBarSize={72} fill={SALE_KIND_COLORS.tip} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} />
              <Bar dataKey="ppv" name="PPV" stackId="k" maxBarSize={72} fill={SALE_KIND_COLORS.ppv} stroke="var(--surface)" strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ChartFrame>
          <ul className="sr-only">
            {monthly.map(m => <li key={m.month}>{m.label}: {formatUsd(m.ppv)} PPV, {formatUsd(m.tips)} tips</li>)}
          </ul>
        </>
      )}
      {byCreator.length > 1 && (
        <ul className="flex flex-col gap-3">
          {byCreator.map(c => (
            <li key={c.creatorId}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <CreatorChip creatorId={c.creatorId} size="xs" />
                <span className="shrink-0 font-medium tabular-nums">{formatUsd(c.lifetime)}</span>
              </div>
              <div className="mt-1 flex items-center gap-3">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-default" aria-hidden>
                  <span
                    className="block h-full rounded-full"
                    style={{ width: lifetime > 0 ? `${(Math.max(c.lifetime, 0) / lifetime) * 100}%` : '0%', background: SEQUENTIAL_COLOR }}
                  />
                </span>
                <span className="shrink-0 text-xs text-muted">Last {daysAgo(c.lastPurchaseAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ReportSection>
  );
}

// ─── Customs ─────────────────────────────────────────────────────────

function Customs({ report, timezone }: { report: FanReport; timezone: string }) {
  const { customs } = report;
  const { outstanding, abandoned } = customs;
  if (customs.total === 0) {
    return <ReportSection title="Customs and campaigns"><p className="text-sm text-muted">This fan hasn&apos;t ordered a custom.</p></ReportSection>;
  }
  const abandonedMeta = [
    abandoned.amount > 0 && `${formatUsd(abandoned.amount)} never paid`,
    abandoned.unknownAmount > 0 && `${abandoned.unknownAmount} archived before amounts were kept`,
  ].filter(Boolean).join(' · ');

  return (
    <ReportSection
      title="Customs and campaigns"
      note={[
        pluralise(customs.total, 'order'),
        customs.completed > 0 && `${customs.completed} completed`,
        customs.rejected > 0 && `${customs.rejected} rejected`,
      ].filter(Boolean).join(' · ')}
    >
      <dl className="grid grid-cols-3 gap-4">
        <Fact label="Lifetime value" value={formatUsd(customs.collected)} meta={`paid across ${pluralise(customs.total, 'order')}`} />
        <Fact label="Unpaid" value={formatUsd(outstanding.amount)} meta={outstanding.count ? `owed on ${pluralise(outstanding.count, 'live custom')}` : 'nothing owed'} />
        <Fact label="Abandoned" value={String(abandoned.count)} meta={abandoned.count === 0 ? 'none archived unpaid' : abandonedMeta} />
      </dl>
      <div className="flex flex-wrap gap-1.5">
        {customs.byType.map(t => <AttrChip key={t.type}>{typeLabel(t.type)}<span className="ml-1.5 tabular-nums text-muted">{t.count}</span></AttrChip>)}
      </div>
      <ul className="divide-y divide-separator">
        {customs.items.map(item => <CustomRow key={item.id} item={item} fanName={report.name} timezone={timezone} />)}
      </ul>
    </ReportSection>
  );
}

function CustomRow({ item, fanName, timezone }: { item: FanCustomItem; fanName: string | null; timezone: string }) {
  // A campaign has no approval, only open or archived.
  const status: CRStatus = item.isCampaign ? (item.isArchived ? 'Archived' : 'In Progress') : (item.status as CRStatus);
  const otherName = item.fanName && fanName && item.fanName.toLowerCase() !== fanName.toLowerCase() ? item.fanName : null;
  return (
    <li className="flex gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Chip size="sm" variant="soft" color={STATUS_CHIP[status] ?? 'default'}>{item.isCampaign && !item.isArchived ? 'Open' : status}</Chip>
          <AttrChip>{typeLabel(item.type)}</AttrChip>
          {item.CR && <span className="font-mono text-xs">{item.CR}</span>}
          {item.creatorId && <CreatorChip creatorId={item.creatorId} size="xs" />}
        </div>
        {item.description && <p className="mt-1 max-w-prose text-sm text-muted">{item.description}</p>}
        <p className="mt-0.5 text-xs text-muted">
          {item.createdTime ? formatSaleDateTime(item.createdTime, timezone) : '—'}{otherName && `, as “${otherName}”`}
        </p>
      </div>
      <div className="w-36 shrink-0 text-right text-sm tabular-nums">
        {formatUsd(item.abandoned && item.abandonedAmount !== null ? item.collected + item.abandonedAmount : item.totalAmount)}
        <span className="block text-xs text-muted">
          {item.outstanding > 0 ? <span className="text-danger-soft-foreground">owes {formatUsd(item.outstanding)}</span>
            : item.abandoned ? <span className="text-warning">abandoned{item.abandonedAmount !== null && `, ${formatUsd(item.abandonedAmount)} unpaid`}</span>
            : item.status === 'Rejected' ? 'rejected'
            : `paid ${formatUsd(item.collected)}`}
        </span>
      </div>
    </li>
  );
}

// ─── Purchases ───────────────────────────────────────────────────────

function Purchases({ report, timezone }: { report: FanReport; timezone: string }) {
  const [all, setAll] = useState(false);
  const { purchases } = report;
  const shown = all ? purchases : purchases.slice(0, PURCHASES_SHOWN);
  // Newest first; the first one at or before the cutover gets the marker.
  const cutoverIndex = shown.findIndex(p => Date.parse(p.occurredAt) <= SALES_CUTOVER_AT);
  const manyCreators = new Set(purchases.map(p => p.creatorId)).size > 1;

  return (
    <ReportSection title="Purchases" basis="gross" note={purchases.length > 0 && pluralise(purchases.length, 'purchase')}>
      {purchases.length === 0 && <p className="text-sm text-muted">No purchases on record.</p>}
      <ul className="divide-y divide-separator">
        {shown.map((p, index) => (
          <li key={p.saleId} className="py-2">
            {index === cutoverIndex && index > 0 && <p className="pb-1 text-xs text-muted">Infloww history, up to 08:50 on 4 Oct (salary time)</p>}
            <div className="flex items-center gap-3 text-sm">
              <span className="w-32 shrink-0 tabular-nums text-muted">{formatSaleDateTime(p.occurredAt, timezone)}</span>
              <AttrChip>{saleTypeLabel(p.type)}</AttrChip>
              {manyCreators && p.creatorId && <CreatorChip creatorId={p.creatorId} size="xs" />}
              <span className="min-w-0 flex-1 truncate text-muted">{p.earnedBy ?? 'Unassigned'}</span>
              <span className="tabular-nums">{formatUsd(p.gross)}</span>
            </div>
          </li>
        ))}
      </ul>
      {purchases.length > PURCHASES_SHOWN && (
        <Button size="sm" variant="tertiary" onPress={() => setAll(open => !open)}>
          {all ? 'Show fewer' : `Show all ${purchases.length}`}
        </Button>
      )}
    </ReportSection>
  );
}

// ─── Side column ─────────────────────────────────────────────────────

/** Every name the fan has been given on a custom: the evidence behind a customs name. */
function NamesOnCustoms({ report }: { report: FanReport }) {
  const names = useMemo(() => {
    const tally = new Map<string, { name: string; count: number }>();
    for (const item of report.customs.items) {
      const name = item.fanName.trim();
      if (!name) continue;
      const entry = tally.get(name.toLowerCase()) ?? { name, count: 0 };
      entry.count += 1;
      tally.set(name.toLowerCase(), entry);
    }
    return [...tally.values()].sort((a, b) => b.count - a.count);
  }, [report]);
  if (names.length < 2) return null;
  return (
    <ReportSection title="Called on customs">
      <ul className="flex flex-col gap-2 text-sm">
        {names.map(n => (
          <li key={n.name} className="flex justify-between gap-3">
            <span className="truncate">{n.name}</span>
            <span className="tabular-nums text-muted">×{n.count}</span>
          </li>
        ))}
      </ul>
    </ReportSection>
  );
}

function EarnedBy({ report }: { report: FanReport }) {
  if (report.earnedBy.length === 0) return null;
  return (
    <ReportSection title="Earned by" basis="gross">
      <ul className="flex flex-col gap-2 text-sm">
        {report.earnedBy.map(e => (
          <li key={e.label} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{e.label}</span>
            <span className="shrink-0 tabular-nums">{formatUsd(e.gross)}<span className="text-xs text-muted"> · {pluralise(e.count, 'sale')}</span></span>
          </li>
        ))}
      </ul>
    </ReportSection>
  );
}

function Acquisition({ report }: { report: FanReport }) {
  return (
    <ReportSection title="Acquired through">
      {report.acquisition.length === 0 ? (
        <p className="text-sm text-muted">No link on record.</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {report.acquisition.map(a => (
            <li key={`${a.creatorId}-${a.linkId}`} className="flex flex-col items-start gap-1">
              <span className="break-words">{a.kind === 'free-trial' ? 'Free-trial link' : 'Tracking link'} · {a.linkName ?? a.linkId}</span>
              <CreatorChip creatorId={a.creatorId} size="xs" />
            </li>
          ))}
        </ul>
      )}
    </ReportSection>
  );
}

function Subscriptions({ report, timezone }: { report: FanReport; timezone: string }) {
  if (report.subscriptions.length === 0) return null;
  return (
    <ReportSection title="Subscriptions">
      <ul className="flex flex-col gap-3 text-sm">
        {report.subscriptions.map(s => (
          <li key={s.id}>
            {SUB_TYPE[s.subType ?? ''] ?? s.subType ?? 'Subscribed'}
            <span className="block text-xs tabular-nums text-muted">
              {s.at ? formatSaleDateTime(s.at, timezone) : '—'}{s.priceGross > 0 && ` · ${formatUsd(s.priceGross)}`}
            </span>
          </li>
        ))}
      </ul>
    </ReportSection>
  );
}
