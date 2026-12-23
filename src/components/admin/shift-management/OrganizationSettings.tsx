'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Button, Chip, Popover, SearchField, Skeleton, toast } from '@heroui/react';
import { useTimeTrackingSettings, type OverridePatch, type TimeTrackingSettingsGroup, type TimeTrackingSettingsUser } from '@/hooks/useTimeTrackingSettings';
import {
  IDLE_INPUT_MODES,
  IDLE_INPUT_MODE_LABELS,
  MAX_IDLE_TIMEOUT_MINUTES,
  MIN_IDLE_TIMEOUT_MINUTES,
  TIME_TRACKING_SETTING_KEYS,
  isValidIdleMinutes,
  resolveTimeTrackingSettings,
  sortGroupsByPrecedence,
  type IdleInputMode,
  type SettingSource,
  type TimeTrackingOverrides,
  type TimeTrackingSettingKey,
  type TimeTrackingSettings,
} from '@/lib/timeTrackingSettings';
import { DEFAULT_SHIFT_BREAK_POLICY, type ShiftBreakPolicy } from '@/lib/shiftBreakPolicy';
import { SALARY_TIMEZONE } from '@/lib/salary/salaryConstants';
import { Segmented } from '@/components/filters/Segmented';
import { UserAvatar } from '@/components/people/UserAvatar';
import { FormSection, FormSkeleton } from '@/components/settings/FormSection';
import { SwitchRow } from '@/components/settings/SwitchRow';
import { useServerDraft } from '@/components/settings/useServerDraft';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { useSlashFocus } from '@/hooks/useSlashFocus';
import { WholeNumberField, WideSection } from './settingsParts';

const SETTING_LABELS: Record<TimeTrackingSettingKey, string> = {
  enableIdleTimeout: 'Idle timeout',
  idleTimeoutMinutes: 'Idle after',
  idleInputMode: 'Counts as activity',
  enableScreenshots: 'Screenshots',
  inputMonitoring: 'Input monitoring',
};

const SOURCE_RANK: Record<SettingSource['kind'], number> = { org: 0, group: 1, user: 2 };

function formatValue(key: TimeTrackingSettingKey, value: TimeTrackingSettings[TimeTrackingSettingKey]): string {
  if (key === 'idleTimeoutMinutes') return `${value} min`;
  if (key === 'idleInputMode') return IDLE_INPUT_MODE_LABELS[value as IdleInputMode];
  return value ? 'On' : 'Off';
}

/** "After 6 min", plus the input type when it isn't the default either-input. */
function idleText(values: TimeTrackingSettings): string {
  if (!values.enableIdleTimeout) return 'Off';
  const base = `After ${values.idleTimeoutMinutes} min`;
  return values.idleInputMode === 'any' ? base : `${base} · ${IDLE_INPUT_MODE_LABELS[values.idleInputMode]}`;
}

function sourceLabel(source: SettingSource): string {
  if (source.kind === 'user') return 'Custom';
  if (source.kind === 'group') return `From ${source.groupName}`;
  return 'Organization default';
}

/** The idle cell folds three settings into one; credit whichever is most specific. */
function idleSummary(values: TimeTrackingSettings, sources: Record<TimeTrackingSettingKey, SettingSource>) {
  if (!values.enableIdleTimeout) return { text: 'Off', source: sources.enableIdleTimeout };
  const source = [sources.idleTimeoutMinutes, sources.idleInputMode].reduce(
    (best, s) => (SOURCE_RANK[s.kind] >= SOURCE_RANK[best.kind] ? s : best),
    sources.enableIdleTimeout,
  );
  return { text: idleText(values), source };
}

function overrideCount(o: TimeTrackingOverrides): number {
  return TIME_TRACKING_SETTING_KEYS.filter(k => o[k] !== undefined).length;
}

function savedToast(updatedUsers: number) {
  toast.success('Settings saved', {
    description:
      updatedUsers === 0
        ? "No one's effective settings changed."
        : `${updatedUsers} ${updatedUsers === 1 ? 'user' : 'users'} updated. Running sessions pick this up immediately.`,
  });
}

// ─── Panel ─────────────────────────────────────────────────────────────

export default function OrganizationSettings() {
  const { org, shiftBreaks, groups, users, loading, error, refetch, saveOrg, saveShiftBreaks, saveGroup, saveUser } =
    useTimeTrackingSettings();

  if (loading) return <FormSkeleton rows={['line', 'field']} />;
  // Without the defaults there is nothing to edit; with them, a failed reload
  // after a save keeps the page up.
  if (!org) return <LoadError message={error ?? 'The settings are missing.'} onRetry={refetch} />;

  return (
    <div>
      <p className="mb-8 max-w-[70ch] text-sm text-muted">
        Each setting resolves independently: a user&apos;s own setting wins, then their group&apos;s,
        then the organization default. Anything not set at a level is inherited from the one below it.
      </p>
      {error && <div className="mb-8"><LoadError message={error} onRetry={refetch} /></div>}
      <OrgDefaultsSection org={org} onSave={saveOrg} />
      <OrgTimezoneSection />
      <ShiftBreaksSection policy={shiftBreaks ?? DEFAULT_SHIFT_BREAK_POLICY} onSave={saveShiftBreaks} />
      <GroupsSection org={org} groups={groups} onSave={saveGroup} />
      <UsersSection org={org} groups={groups} users={users} onSave={saveUser} />
    </div>
  );
}

const MINUTES_RULE = `Enter a whole number from ${MIN_IDLE_TIMEOUT_MINUTES} to ${MAX_IDLE_TIMEOUT_MINUTES}.`;

function parseMinutes(text: string): number | null {
  const minutes = Number(text);
  return /^\d+$/.test(text.trim()) && isValidIdleMinutes(minutes) ? minutes : null;
}

/** Shown only once a section has changed, so each section saves on its own. */
function SectionActions({ saveLabel, saving, canSave = true, onDiscard, onSave }: {
  saveLabel: string;
  saving: boolean;
  canSave?: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="tertiary" isDisabled={saving} onPress={onDiscard}>Discard</Button>
      <Button isDisabled={!canSave} isPending={saving} onPress={onSave}>{saving ? 'Saving…' : saveLabel}</Button>
    </div>
  );
}

// ─── Organization defaults ─────────────────────────────────────────────

function OrgDefaultsSection({
  org,
  onSave,
}: {
  org: TimeTrackingSettings;
  onSave: (s: TimeTrackingSettings) => Promise<number>;
}) {
  // The minutes are held as typed, so an unfinished number is not rewritten.
  const server = useMemo(() => ({ ...org, minutesText: String(org.idleTimeoutMinutes) }), [org]);
  const { draft, setDraft, dirty, reset } = useServerDraft(server);
  const [saving, setSaving] = useState(false);
  const minutes = parseMinutes(draft.minutesText);
  const set = (patch: Partial<typeof draft>) => setDraft(d => ({ ...d, ...patch }));

  const handleSave = async () => {
    if (minutes === null) return;
    setSaving(true);
    try {
      savedToast(await onSave({
        enableIdleTimeout: draft.enableIdleTimeout,
        idleTimeoutMinutes: minutes,
        idleInputMode: draft.idleInputMode,
        enableScreenshots: draft.enableScreenshots,
        inputMonitoring: draft.inputMonitoring,
      }));
    } catch (err) {
      toast.danger('Could not save organization defaults', {
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormSection
      title="Organization defaults"
      description="Applies to everyone who tracks time, unless their group or their own settings say otherwise."
    >
      <SwitchRow
        label="Idle timeout"
        description="Pause working time when there is no input. Idle time is not counted as worked."
        isSelected={draft.enableIdleTimeout}
        onChange={on => set({ enableIdleTimeout: on })}
      />
      <WholeNumberField
        label="Idle after (minutes)"
        value={draft.minutesText}
        onChange={minutesText => set({ minutesText })}
        isDisabled={!draft.enableIdleTimeout}
        error={minutes === null ? MINUTES_RULE : undefined}
        description={`Minutes without counted input before a session goes idle (${MIN_IDLE_TIMEOUT_MINUTES}–${MAX_IDLE_TIMEOUT_MINUTES}).`}
      />
      <div className="flex flex-col gap-1.5">
        <span id="org-idle-input" className="text-sm font-medium">{SETTING_LABELS.idleInputMode}</span>
        <Segmented
          aria-labelledby="org-idle-input"
          value={draft.idleInputMode}
          options={IDLE_INPUT_MODES.map(mode => ({ value: mode, label: IDLE_INPUT_MODE_LABELS[mode] }))}
          onChange={idleInputMode => set({ idleInputMode })}
          isDisabled={!draft.enableIdleTimeout}
        />
        <p className="text-xs text-muted">
          Which input keeps a session active. With Keyboard only, moving the mouse does not stop it going idle; with Mouse only, typing does not. Needs app v0.15.0 or later — older versions count either input.
        </p>
      </div>
      <SwitchRow
        label={SETTING_LABELS.enableScreenshots}
        description="Capture periodic screenshots while working. Activity % is only measured when this is on."
        isSelected={draft.enableScreenshots}
        onChange={on => set({ enableScreenshots: on })}
      />
      <SwitchRow
        label={SETTING_LABELS.inputMonitoring}
        description="Records when keys are pressed and what kind of key — never which key — so Chatter Analytics can flag a machine-regular rhythm or modifier-only input. Mac users are asked to allow Input Monitoring. Shown to admins only; it never changes worked time. Needs app v0.17.0 or later."
        isSelected={draft.inputMonitoring}
        onChange={on => set({ inputMonitoring: on })}
      />
      {dirty && (
        <SectionActions
          saveLabel="Save defaults"
          saving={saving}
          canSave={minutes !== null}
          onDiscard={reset}
          onSave={() => void handleSave()}
        />
      )}
    </FormSection>
  );
}

// ─── Organization timezone (read-only) ─────────────────────────────────

/**
 * Shown, not editable — deliberately. The salary day boundary is compiled into
 * `salaryDate.ts` as a fixed offset, stamped onto every stored sale, override
 * and leave period, and has to match the zone the sales sources and the CRM exports report
 * in. Changing it is an engineering change with a data migration, not a toggle
 * (ca-salary.md §7). Surfacing it here is what makes it discoverable.
 */
function OrgTimezoneSection() {
  return (
    <FormSection
      title="Organization timezone"
      description="The clock every agent's pay days are counted on, wherever they work from."
    >
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-sm font-medium">SAST — South African Standard Time</p>
          <p className="text-sm text-muted">
            <span className="tabular-nums">UTC+2</span> all year, no daylight saving · {SALARY_TIMEZONE}
          </p>
        </div>
        <Chip size="sm"><Lock className="size-3" aria-hidden /> Fixed</Chip>
      </div>
      <div className="text-sm text-muted">
        <p className="font-medium text-foreground">What it controls</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          <li>Salary days and months run midnight to midnight SAST. A shift is paid on the day it starts; a sale counts on the day it happened.</li>
          <li>Leave periods, month finalisation and the payday and overtime reminders.</li>
          <li>The OnlyMonster sync and sales imports, which must match the zone the CRM reports in.</li>
        </ul>
        <p className="mt-3">
          Everyone still <span className="text-foreground">reads</span> times in their own timezone; salary pages show
          the SAST equivalent on hover. Changing this zone would re-date stored sales and pay, so it isn&apos;t
          editable here.
        </p>
      </div>
    </FormSection>
  );
}

// ─── Shift breaks (organization-only) ──────────────────────────────────

function ShiftBreaksSection({
  policy,
  onSave,
}: {
  policy: ShiftBreakPolicy;
  onSave: (p: ShiftBreakPolicy) => Promise<number>;
}) {
  const { draft, setDraft, dirty, reset } = useServerDraft(policy);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      toast.success('Settings saved', {
        description: 'Running sessions pick this up within 15 minutes.',
      });
    } catch (err) {
      toast.danger('Could not save shift break rules', {
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormSection
      title="Breaks on scheduled shifts"
      description="Applies organization-wide and can't be changed per group or person."
    >
      <SwitchRow
        label="No breaks in the first or last hour of a shift"
        description={
          <>
            Blocks starting a break during the first hour and the last hour of a scheduled shift.
            A break already running is not ended.{' '}
            <span className="font-medium text-foreground">Only applies to people with a shift scheduled in Shift Management.</span>{' '}
            People who track time without a shift, and time worked outside a scheduled shift, are never affected.
          </>
        }
        isSelected={draft.restrictBreaksAtShiftEdges}
        onChange={on => setDraft({ restrictBreaksAtShiftEdges: on })}
      />
      {dirty && <SectionActions saveLabel="Save" saving={saving} onDiscard={reset} onSave={() => void handleSave()} />}
    </FormSection>
  );
}

// ─── Shared cells + editor ─────────────────────────────────────────────

function ValueCell({ text, source, custom }: { text: string; source: string; custom: boolean }) {
  return (
    <td className="table__cell">
      <div className="flex items-center gap-1.5 text-sm tabular-nums">
        <span className={custom ? 'font-medium' : undefined}>{text}</span>
        {custom && <Chip size="sm">Custom</Chip>}
      </div>
      {!custom && <div className="truncate text-xs text-muted">{source}</div>}
    </td>
  );
}

type Draft = Record<TimeTrackingSettingKey, 'inherit' | boolean | number | IdleInputMode>;

const INHERIT = { value: 'inherit', label: 'Inherit' } as const;
const ON_OFF = [INHERIT, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] as const;
const MINUTES_MODES = [INHERIT, { value: 'custom', label: 'Custom' }] as const;
const INPUT_MODES: ReadonlyArray<{ value: IdleInputMode | 'inherit'; label: string }> = [
  INHERIT,
  { value: 'any', label: 'Either' },
  { value: 'keyboard', label: 'Keyboard' },
  { value: 'mouse', label: 'Mouse' },
];

function toDraft(o: TimeTrackingOverrides): Draft {
  return {
    enableIdleTimeout: o.enableIdleTimeout ?? 'inherit',
    idleTimeoutMinutes: o.idleTimeoutMinutes ?? 'inherit',
    idleInputMode: o.idleInputMode ?? 'inherit',
    enableScreenshots: o.enableScreenshots ?? 'inherit',
    inputMonitoring: o.inputMonitoring ?? 'inherit',
  };
}

/**
 * Inherit / set editor for one group or one user. `inherited` is what each
 * setting would be with no override here, and where it would come from — the
 * thing an admin needs to see before deciding to override at all.
 */
function OverrideEditor({
  title,
  overrides,
  inherited,
  onSave,
  onDone,
}: {
  title: string;
  overrides: TimeTrackingOverrides;
  inherited: { values: TimeTrackingSettings; sources: Record<TimeTrackingSettingKey, SettingSource> };
  onSave: (patch: OverridePatch) => Promise<number>;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(overrides));
  const [minutesText, setMinutesText] = useState(
    String(overrides.idleTimeoutMinutes ?? inherited.values.idleTimeoutMinutes),
  );
  const [saving, setSaving] = useState(false);

  const minutesCustom = draft.idleTimeoutMinutes !== 'inherit';
  const minutes = Number(minutesText);
  const minutesValid = !minutesCustom || parseMinutes(minutesText) !== null;
  const effectiveIdleOn =
    draft.enableIdleTimeout === 'inherit' ? inherited.values.enableIdleTimeout : draft.enableIdleTimeout === true;

  const patch = useMemo(() => {
    const out: OverridePatch = {};
    const finalDraft: Draft = { ...draft, idleTimeoutMinutes: minutesCustom ? minutes : 'inherit' };
    for (const key of TIME_TRACKING_SETTING_KEYS) {
      const next = finalDraft[key] === 'inherit' ? undefined : finalDraft[key];
      if (next !== overrides[key]) out[key] = next === undefined ? null : next;
    }
    return out;
  }, [draft, minutesCustom, minutes, overrides]);
  const dirty = Object.keys(patch).length > 0;

  const handleSave = async () => {
    setSaving(true);
    try {
      savedToast(await onSave(patch));
      onDone();
    } catch (err) {
      toast.danger(`Could not save settings for ${title}`, {
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const inheritsLine = (key: TimeTrackingSettingKey) =>
    `Inherits ${formatValue(key, inherited.values[key])} · ${sourceLabel(inherited.sources[key])}`;

  const note = (text: string) => <p className="text-xs text-muted">{text}</p>;
  const unused = note('Not used while idle timeout is off.');

  const booleanRow = (key: 'enableIdleTimeout' | 'enableScreenshots' | 'inputMonitoring') => (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <span id={`ov-${key}`} className="text-sm">{SETTING_LABELS[key]}</span>
        <Segmented
          size="sm"
          aria-labelledby={`ov-${key}`}
          value={draft[key] === 'inherit' ? 'inherit' : draft[key] ? 'on' : 'off'}
          options={ON_OFF}
          onChange={v => setDraft(d => ({ ...d, [key]: v === 'inherit' ? 'inherit' : v === 'on' }))}
        />
      </div>
      {draft[key] === 'inherit' && note(inheritsLine(key))}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="truncate text-sm font-medium">{title}</h3>
        {note('Choose Inherit to follow the level below.')}
      </div>

      {booleanRow('enableIdleTimeout')}

      <div className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <span id="ov-idleTimeoutMinutes" className="pt-1.5 text-sm">{SETTING_LABELS.idleTimeoutMinutes}</span>
          <div className="flex items-start gap-2">
            {minutesCustom && (
              <WholeNumberField
                hideLabel
                label="Idle after, minutes"
                value={minutesText}
                onChange={setMinutesText}
                error={minutesValid ? undefined : `${MIN_IDLE_TIMEOUT_MINUTES}–${MAX_IDLE_TIMEOUT_MINUTES}`}
                isDisabled={!effectiveIdleOn}
              />
            )}
            <Segmented
              size="sm"
              aria-labelledby="ov-idleTimeoutMinutes"
              value={minutesCustom ? 'custom' : 'inherit'}
              options={MINUTES_MODES}
              onChange={v => setDraft(d => ({ ...d, idleTimeoutMinutes: v === 'inherit' ? 'inherit' : minutes || inherited.values.idleTimeoutMinutes }))}
              isDisabled={!effectiveIdleOn}
            />
          </div>
        </div>
        {!effectiveIdleOn ? unused : !minutesCustom && note(inheritsLine('idleTimeoutMinutes'))}
      </div>

      <div className="flex flex-col gap-1">
        <span id="ov-idleInputMode" className="text-sm">{SETTING_LABELS.idleInputMode}</span>
        <Segmented
          size="sm"
          fullWidth
          aria-labelledby="ov-idleInputMode"
          value={draft.idleInputMode as IdleInputMode | 'inherit'}
          options={INPUT_MODES}
          onChange={idleInputMode => setDraft(d => ({ ...d, idleInputMode }))}
          isDisabled={!effectiveIdleOn}
        />
        {!effectiveIdleOn ? unused : draft.idleInputMode === 'inherit' && note(inheritsLine('idleInputMode'))}
      </div>

      {booleanRow('enableScreenshots')}
      {booleanRow('inputMonitoring')}

      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" isDisabled={saving} onPress={() => setDraft(toDraft({}))}>Inherit all</Button>
        <div className="flex gap-2">
          <Button variant="tertiary" size="sm" isDisabled={saving} onPress={onDone}>Cancel</Button>
          <Button size="sm" isDisabled={!dirty || !minutesValid} isPending={saving} onPress={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The last cell of a row: Edit, with the editor in a popover beside it. */
function EditCell({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <td className="table__cell text-right">
      <Popover isOpen={open} onOpenChange={setOpen}>
        <Button variant="ghost" size="sm" aria-label={label}>Edit</Button>
        <Popover.Content placement="bottom end" className="w-96">
          <Popover.Dialog aria-label={label}>{children(() => setOpen(false))}</Popover.Dialog>
        </Popover.Content>
      </Popover>
    </td>
  );
}

function SettingsColumns({ first }: { first: string }) {
  return (
    <thead className="table__header">
      <tr>
        <th scope="col" className="table__column">{first}</th>
        <th scope="col" className="table__column">Idle timeout</th>
        <th scope="col" className="table__column">Screenshots</th>
        <th scope="col" className="table__column">Input monitoring</th>
        <th scope="col" className="table__column w-20"><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
  );
}

// ─── Groups ────────────────────────────────────────────────────────────

function GroupsSection({
  org,
  groups,
  onSave,
}: {
  org: TimeTrackingSettings;
  groups: TimeTrackingSettingsGroup[];
  onSave: (id: string, patch: OverridePatch) => Promise<number>;
}) {
  const ordered = useMemo(() => sortGroupsByPrecedence(groups), [groups]);
  const orgSources: Record<TimeTrackingSettingKey, SettingSource> = {
    enableIdleTimeout: { kind: 'org' },
    idleTimeoutMinutes: { kind: 'org' },
    idleInputMode: { kind: 'org' },
    enableScreenshots: { kind: 'org' },
    inputMonitoring: { kind: 'org' },
  };

  return (
    <WideSection
      title="Group settings"
      description="Set a different policy for a whole team. When someone is in several groups that set the same option, the group higher in this list wins."
    >
      <PlainTable aria-label="Group settings">
        <SettingsColumns first="Group" />
        <tbody className="table__body">
          {ordered.map(group => {
            const { values } = resolveTimeTrackingSettings(org, [], group.overrides);
            const o = group.overrides;
            const idleCustom =
              o.enableIdleTimeout !== undefined ||
              (values.enableIdleTimeout && (o.idleTimeoutMinutes !== undefined || o.idleInputMode !== undefined));
            return (
              <tr key={group.id} className="table__row">
                <th scope="row" className="table__cell text-left font-normal">
                  <div className="text-sm font-medium">{group.name}</div>
                  <div className="text-xs tabular-nums text-muted">
                    {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'} tracking time
                  </div>
                </th>
                <ValueCell text={idleText(values)} custom={idleCustom} source="Organization default" />
                <ValueCell
                  text={formatValue('enableScreenshots', values.enableScreenshots)}
                  custom={o.enableScreenshots !== undefined}
                  source="Organization default"
                />
                <ValueCell
                  text={formatValue('inputMonitoring', values.inputMonitoring)}
                  custom={o.inputMonitoring !== undefined}
                  source="Organization default"
                />
                <EditCell label={`Edit settings for ${group.name}`}>
                  {close => (
                    <OverrideEditor
                      title={group.name}
                      overrides={group.overrides}
                      inherited={{ values: org, sources: orgSources }}
                      onSave={patch => onSave(group.id, patch)}
                      onDone={close}
                    />
                  )}
                </EditCell>
              </tr>
            );
          })}
        </tbody>
      </PlainTable>
    </WideSection>
  );
}

// ─── Users ─────────────────────────────────────────────────────────────

function UsersSection({
  org,
  groups,
  users,
  onSave,
}: {
  org: TimeTrackingSettings;
  groups: TimeTrackingSettingsGroup[];
  users: TimeTrackingSettingsUser[];
  onSave: (id: string, patch: OverridePatch) => Promise<number>;
}) {
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [show, setShow] = useState<'all' | 'custom'>('all');
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  const groupById = useMemo(() => new Map(groups.map(g => [g.id, g])), [groups]);
  const customCount = useMemo(() => users.filter(u => overrideCount(u.overrides) > 0).length, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users
      .filter(u => !q || u.displayName.toLowerCase().includes(q))
      .filter(u => groupFilter === 'all' || u.groups.includes(groupFilter))
      .filter(u => show === 'all' || overrideCount(u.overrides) > 0)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [users, query, groupFilter, show]);

  const clearFilters = () => {
    setQuery('');
    setGroupFilter('all');
    setShow('all');
  };

  return (
    <WideSection
      title="User settings"
      description="Override the policy for one person. Values marked Custom are set on the user; everything else is inherited."
    >
      <div className="flex flex-wrap items-center gap-2">
        <SearchField aria-label="Search people" value={query} onChange={setQuery} className="w-56">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchRef} placeholder="Search people…" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <OptionSelect
          aria-label="Group"
          variant="primary"
          className="w-44"
          value={groupFilter}
          options={[{ value: 'all', label: 'All groups' }, ...sortGroupsByPrecedence(groups).map(g => ({ value: g.id, label: g.name }))]}
          onChange={setGroupFilter}
        />
        <Segmented
          aria-label="Show"
          value={show}
          options={[
            { value: 'all', label: <>Everyone <span className="tabular-nums text-muted">{users.length}</span></> },
            { value: 'custom', label: <>Custom only <span className="tabular-nums text-muted">{customCount}</span></> },
          ]}
          onChange={setShow}
        />
      </div>

      {users.length === 0 ? (
        <p className="text-sm text-muted">No one has time tracking access yet.</p>
      ) : filtered.length === 0 ? (
        <PageEmptyState
          title="Nobody matches these filters"
          action={<Button variant="secondary" onPress={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <PlainTable aria-label="User settings">
          <SettingsColumns first="Person" />
          <tbody className="table__body">
            {filtered.map(u => {
              const idle = idleSummary(u.effective, u.sources);
              const userGroups = u.groups.map(id => groupById.get(id)).filter((g): g is TimeTrackingSettingsGroup => !!g);
              const name = u.displayName || 'User';
              return (
                <tr key={u.uid} className="table__row">
                  <th scope="row" className="table__cell text-left font-normal">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar name={name} photoURL={u.photoURL} className="size-8 shrink-0 text-xs" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{name}</div>
                        <div className="truncate text-xs text-muted">
                          {userGroups.map(g => g.name).join(' · ') || 'No group'}
                        </div>
                      </div>
                    </div>
                  </th>
                  <ValueCell text={idle.text} source={sourceLabel(idle.source)} custom={idle.source.kind === 'user'} />
                  <ValueCell
                    text={formatValue('enableScreenshots', u.effective.enableScreenshots)}
                    source={sourceLabel(u.sources.enableScreenshots)}
                    custom={u.sources.enableScreenshots.kind === 'user'}
                  />
                  <ValueCell
                    text={formatValue('inputMonitoring', u.effective.inputMonitoring)}
                    source={sourceLabel(u.sources.inputMonitoring)}
                    custom={u.sources.inputMonitoring.kind === 'user'}
                  />
                  <EditCell label={`Edit settings for ${name}`}>
                    {close => (
                      <OverrideEditor
                        title={name}
                        overrides={u.overrides}
                        inherited={resolveTimeTrackingSettings(org, userGroups, {})}
                        onSave={patch => onSave(u.uid, patch)}
                        onDone={close}
                      />
                    )}
                  </EditCell>
                </tr>
              );
            })}
          </tbody>
        </PlainTable>
      )}
    </WideSection>
  );
}

// ─── One person (the person drawer) ─────────────────────────────────────

/**
 * The Users-table editor for a single person, inline rather than in a popover —
 * the person drawer's Settings section. Same editor, same save path, same
 * inheritance read-out, so the two surfaces cannot disagree about a value.
 */
export function PersonTrackingSettings({ uid }: { uid: string }) {
  const { org, groups, users, loading, error, refetch, saveUser } = useTimeTrackingSettings();
  // Bumped on Cancel/Save so the inline editor re-seeds from the saved overrides.
  const [rev, setRev] = useState(0);

  if (loading) return <Skeleton className="h-80 w-full max-w-md rounded-xl" />;
  if (!org) return <LoadError message={error ?? 'The settings are missing.'} onRetry={refetch} />;

  const u = users.find(x => x.uid === uid);
  if (!u) return <p className="text-sm text-muted">This person doesn&apos;t have time tracking access.</p>;

  const groupById = new Map(groups.map(g => [g.id, g]));
  const userGroups = u.groups.map(id => groupById.get(id)).filter((g): g is TimeTrackingSettingsGroup => !!g);
  const inherited = resolveTimeTrackingSettings(org, userGroups, {});

  return (
    <div className="max-w-md">
      <OverrideEditor
        key={`${rev}:${JSON.stringify(u.overrides)}`}
        title="Time tracking for this person"
        overrides={u.overrides}
        inherited={inherited}
        onSave={patch => saveUser(uid, patch)}
        onDone={() => setRev(r => r + 1)}
      />
    </div>
  );
}
