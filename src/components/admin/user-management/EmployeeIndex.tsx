'use client';

import { Check, Copy, Send } from 'lucide-react';
import { Button, Checkbox, Chip, toast } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useCopied } from '@/hooks/useCopied';
import type { AdminFullUser, AdminGroup } from '@/hooks/useAdminUsers';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { isFreelancer } from '@/lib/userAccess';
import { cn } from '@/lib/utils';
import { endDateInfo, personLabel } from './accessFormat';
import { invitedStageLabel, STAGE_COLOR, STAGE_HINT, STAGE_LABEL, userStage, type UserStage } from './userStatus';

/**
 * The employee index: two-line rows in one section per stage, so the questions
 * the page exists to answer (who hasn't set up, who is unassigned, who has no
 * Telegram) line up and scan.
 */

/** Sections are the derived stage vocabulary, in the order they matter. */
const SECTION_ORDER: UserStage[] = ['invited', 'active', 'no-access', 'archived'];

export interface IndexSection {
  stage: UserStage;
  users: AdminFullUser[];
}

function MetaDot() {
  return (
    <span aria-hidden className="px-1.5">
      ·
    </span>
  );
}

/** `today` / `yesterday` / `3d ago` / `4mo ago` / `2y ago`, or null if unusable. */
function formatAge(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const then = new Date(raw).getTime();
  if (Number.isNaN(then)) return null;
  const days = Math.floor((Date.now() - then) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/**
 * The row's recency meta — and the two facts it can be are NOT interchangeable,
 * so the label says which one it is.
 *
 * This used to read "seen 4mo ago" off `lastLoginAt`, which is written once, at
 * sign-in. Nobody quits the Electron shell (rule 9c), so that was reporting how
 * long ago someone last *signed in* — months, routinely — as though it were how
 * long ago they were last here. It made a fleet of daily users look abandoned.
 *
 * `lastActiveAt` is the real answer (see `PresenceReporter`), but it is absent
 * for anyone who has not opened the app since presence reporting shipped. So
 * the fallback is the sign-in date, relabelled honestly rather than dressed up
 * as a sighting.
 */
function recencyMeta(user: AdminFullUser): { label: string; title: string } | null {
  const seen = formatAge(user.lastActiveAt);
  if (seen) {
    return { label: `seen ${seen}`, title: 'Last time this user had the app open.' };
  }
  const signedIn = formatAge(user.lastLoginAt);
  if (signedIn) {
    return {
      label: `signed in ${signedIn}`,
      title:
        'Last sign-in. This user has not had the app open since presence reporting shipped, so there is no "last seen" for them yet.',
    };
  }
  return null;
}

/**
 * The installed desktop build, on the meta line as a code (DESIGN.md §2 — an
 * identifier there takes `font-mono`). It is written by `AppVersionReporter`
 * once per app start, so it is absent for anyone who has not opened the app
 * since that shipped and for anyone who has never signed in — and "absent" is
 * shown rather than skipped, because "which build is this person on?" is a
 * question whose blank answer is itself the finding when chasing an update.
 * Anyone still unprompted for onboarding has no build at all, so the invited
 * section says nothing.
 */
function versionMeta(user: AdminFullUser): { label: string; title: string } | null {
  const platform =
    user.appPlatform === 'darwin' ? 'macOS' : user.appPlatform === 'win32' ? 'Windows' : null;
  if (!user.appVersion) {
    return {
      label: 'v—',
      title:
        'No app version reported. This user has not opened the desktop app since version reporting shipped.',
    };
  }
  return {
    label: `v${user.appVersion}`,
    title: platform
      ? `Installed desktop build on ${platform}.`
      : 'Installed desktop build.',
  };
}

function EmployeeRow({
  user,
  groups,
  selected,
  onToggleSelect,
  onOpen,
  timezone,
}: {
  user: AdminFullUser;
  timezone: string;
  groups: AdminGroup[];
  selected: boolean;
  onToggleSelect: (uid: string) => void;
  onOpen: (uid: string) => void;
}) {
  const [copied, copy] = useCopied();

  const fullName = personLabel(user);
  const freelancer = isFreelancer(user);
  const endDate = endDateInfo(user, timezone);
  const stage = userStage(user);
  const userGroups = (user.groups || [])
    .map((id) => groups.find((g) => g.id === id))
    .filter(Boolean) as AdminGroup[];
  const telegramLinked = !!user.telegram?.userId;
  const recency = recencyMeta(user);
  const version = stage === 'invited' ? null : versionMeta(user);

  const copyEmail = async () => {
    if (!(await copy(user.workEmail))) toast.danger('Could not copy the email address');
  };

  return (
    <li className={cn('flex items-center gap-2 rounded-2xl pl-2', selected && 'bg-default')}>
      {/* Selecting and opening are two intents, so they are two targets. */}
      <Checkbox isSelected={selected} onChange={() => onToggleSelect(user.uid)} aria-label={`Select ${fullName}`}>
        <Checkbox.Content>
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
        </Checkbox.Content>
      </Checkbox>

      <Button
        variant="ghost"
        fullWidth
        onPress={() => onOpen(user.uid)}
        className="h-auto min-w-0 flex-1 justify-start gap-3 py-2 text-left font-normal"
      >
        <UserAvatar name={user.displayName || 'User'} photoURL={user.photoURL} className="size-8 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium">{fullName}</span>
            {!telegramLinked && !freelancer && (
              <span className="shrink-0 text-warning" title="Telegram not linked — alerts will not reach them">
                <Send className="size-3.5" aria-hidden />
                <span className="sr-only">Telegram not linked</span>
              </span>
            )}
            <span className="hidden shrink-0 gap-1 sm:flex">
              {userGroups.map((group) => (
                <Chip key={group.id} size="sm">{group.name}</Chip>
              ))}
              {freelancer && <Chip size="sm">Freelancer</Chip>}
              {userGroups.length === 0 && !freelancer && <span className="text-xs text-muted">Unassigned</span>}
            </span>
          </span>

          <span className="mt-0.5 flex min-w-0 items-center text-xs text-muted">
            <span className="truncate">{user.workEmail}</span>
            {user.jobTitle && (
              <>
                <MetaDot />
                <span className="truncate">{user.jobTitle}</span>
              </>
            )}
            {endDate && (
              <>
                <MetaDot />
                <span className={cn('shrink-0 tabular-nums', endDate.tone === 'warn' && 'text-warning')}>
                  {endDate.label}
                </span>
              </>
            )}
            {stage === 'invited' ? (
              <>
                <MetaDot />
                {/* How far they got decides whether to chase the person or check the email for a typo. */}
                <span className="shrink-0 text-warning">{invitedStageLabel(user)}</span>
              </>
            ) : (
              recency && (
                <>
                  <MetaDot />
                  <span className="shrink-0 tabular-nums" title={recency.title}>
                    {recency.label}
                  </span>
                </>
              )
            )}
            {version && (
              <>
                <MetaDot />
                <span className="shrink-0 font-mono tabular-nums" title={version.title}>
                  {version.label}
                </span>
              </>
            )}
          </span>
        </span>
        <Chip size="sm" variant="soft" color={STAGE_COLOR[stage]} className="hidden shrink-0 sm:inline-flex">
          <span title={STAGE_HINT[stage]}>{STAGE_LABEL[stage]}</span>
        </Chip>
      </Button>

      <Button isIconOnly size="sm" variant="ghost" onPress={() => void copyEmail()} aria-label={`Copy ${fullName}'s login email`}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
    </li>
  );
}

export function EmployeeIndex({
  sections,
  groups,
  selectedUids,
  onToggleSelect,
  onOpen,
  total,
}: {
  sections: IndexSection[];
  groups: AdminGroup[];
  selectedUids: string[];
  onToggleSelect: (uid: string) => void;
  onOpen: (uid: string) => void;
  total: number;
}) {
  const ordered = SECTION_ORDER.map((stage) => sections.find((s) => s.stage === stage)).filter(
    (s): s is IndexSection => !!s && s.users.length > 0,
  );
  const { timezone } = useViewerTimezone();

  return (
    <div>
      {/* Announced, so a filter change says what happened. */}
      <p aria-live="polite" className="mb-3 text-xs tabular-nums text-muted">
        {total} {total === 1 ? 'person' : 'people'}
      </p>

      {ordered.map((section) => (
        <section key={section.stage} className="not-first-of-type:pt-6">
          <h2 className="pb-1 text-xs font-medium text-muted">
            {STAGE_LABEL[section.stage]} <span className="tabular-nums">{section.users.length}</span>
          </h2>
          <ul className="flex flex-col gap-0.5">
            {section.users.map((user) => (
              <EmployeeRow
                key={user.uid}
                user={user}
                groups={groups}
                timezone={timezone}
                selected={selectedUids.includes(user.uid)}
                onToggleSelect={onToggleSelect}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
