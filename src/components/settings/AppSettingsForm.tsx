"use client";

import { memo, useCallback, useState, useEffect, useMemo, type ReactNode } from 'react';
import { CircleAlert, Plus, X } from 'lucide-react';
import {
  Button, ComboBox, Description, Input, Label, ListBox, Switch, toast,
} from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { useAuth } from '@/components/AuthProvider';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { getAppInfo } from '@/lib/appVersion';
import { getTimezoneList, getOffsetForTimezone, TimezoneOption } from '@/lib/timezoneData';
import { markScreenshotBugFixed } from "@/lib/markScreenshotBugFixed";
import { safeTimezone } from '@/lib/utils/timezone';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { FormSection, FormSkeleton, SaveBar } from './FormSection';
import { useServerDraft } from './useServerDraft';

/** Everything the Save button commits. */
interface SavedSettings {
  timezone: string;
  additionalTimezones: string[];
  desktopEnabled: boolean;
  soundEnabled: boolean;
  shiftReminders: boolean;
  screenshotNotifications: boolean;
  timerWidgetEnabled: boolean;
}

const DEFAULT_ADDITIONAL_TZS = ['Africa/Johannesburg', 'Asia/Manila'];

/** Shown only while nothing has loaded; never dirty, so it can never be saved. */
const PLACEHOLDER: SavedSettings = {
  timezone: '',
  additionalTimezones: [],
  desktopEnabled: true,
  soundEnabled: true,
  shiftReminders: true,
  screenshotNotifications: true,
  timerWidgetEnabled: true,
};

function tzOffsetMinutes(tz: string): number {
  const now = new Date();
  const utcMs = now.getTime();
  const localMs = new Date(now.toLocaleString('en-US', { timeZone: safeTimezone(tz) })).getTime();
  return Math.round((localMs - utcMs) / 60000);
}

function getDefaultAdditional(primaryTz: string): string[] {
  const primaryOffset = primaryTz ? tzOffsetMinutes(primaryTz) : null;
  return DEFAULT_ADDITIONAL_TZS.filter(
    tz => primaryOffset === null || tzOffsetMinutes(tz) !== primaryOffset
  );
}

/**
 * A searchable timezone picker. The list is ~400 zones, filtered as you type.
 * Memoised: React Aria builds the whole list even while it is closed, so it
 * should not rebuild every time a switch elsewhere in the form flips.
 */
const TimezoneComboBox = memo(function TimezoneComboBox({
  label,
  items,
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  items: TimezoneOption[];
  value: string;
  onChange: (tz: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <ComboBox
      fullWidth
      selectedKey={value || null}
      onSelectionChange={key => { if (typeof key === 'string') onChange(key); }}
      autoFocus={autoFocus}
    >
      <Label className="sr-only">{label}</Label>
      <ComboBox.InputGroup>
        <Input placeholder="Search time zone or location" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox items={items} renderEmptyState={() => <p className="p-2 text-sm text-muted">No time zones found</p>}>
          {tz => (
            <ListBox.Item id={tz.value} textValue={tz.label}>
              {tz.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
});

/**
 * A switch laid out as a settings row: the label on the left and the control on
 * the right, the whole row pressable, with the explanation underneath. This is
 * HeroUI's own anatomy — `Switch.Content` is the clickable label row and the
 * `Description` is its sibling, announced through `aria-describedby`.
 */
function SwitchRow({
  label,
  description,
  isSelected,
  onChange,
}: {
  label: string;
  description?: ReactNode;
  isSelected: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Switch isSelected={isSelected} onChange={onChange} className="w-full">
      <Switch.Content className="w-full justify-between">
        {label}
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
      {/* HeroUI indents the description past a leading control; this one trails. */}
      {description && <Description className="ps-0 pe-16">{description}</Description>}
    </Switch>
  );
}

/** An action that takes effect at once, outside the form's Save. */
function ActionRow({
  label,
  description,
  action,
}: {
  label: string;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <span className="text-sm text-muted">{description}</span>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export default function AppSettingsForm({ onHasChanges }: { onHasChanges?: (hasChanges: boolean) => void } = {}) {
  const { userData, loading, failed: loadFailed } = useUserData();
  const { user } = useAuth();
  const authFetch = useAuthFetch();

  // Telegram. Read straight off the live user snapshot, so pressing Start in
  // Telegram flips this row to "Connected" without a refresh — the webhook
  // writes `telegram` on the user doc and `useUserData` is an onSnapshot.
  const telegramLinked = !!userData?.telegram?.userId;
  const telegramUsername = userData?.telegram?.username ?? null;
  const [telegramBusy, setTelegramBusy] = useState(false);

  /**
   * What the server holds, in the form's terms (the draft follows it by content
   * — `useServerDraft`). Null until the user doc has arrived: building it from
   * defaults instead let a failed load save those defaults over the person's
   * real preferences.
   */
  const server = useMemo<SavedSettings | null>(() => {
    if (!userData) return null;
    const prefs = userData.notificationPreferences;
    return {
      timezone: userData.timezone || '',
      // undefined = never set → seed with defaults; [] = user explicitly cleared
      additionalTimezones: userData.additionalTimezones !== undefined
        ? userData.additionalTimezones
        : getDefaultAdditional(userData.timezone ?? ''),
      desktopEnabled: prefs?.desktopEnabled !== false,
      soundEnabled: prefs?.soundEnabled !== false,
      // No switch for this one any more, but it is still saved with the rest so
      // a save never overwrites the user's stored value.
      shiftReminders: prefs?.shiftReminders !== false,
      screenshotNotifications: prefs?.screenshotNotifications !== false,
      // Always-visible session timer (macOS menu bar / Windows docked HUD).
      // Absent = never set = on. Only an explicit false switches it off.
      timerWidgetEnabled: userData.timerWidgetEnabled !== false,
    };
  }, [userData]);
  const { draft, setDraft, dirty: hasChanges, reset, markSaved } = useServerDraft(server, PLACEHOLDER);

  // Tell the page, which guards leaving the tab with unsaved changes.
  useEffect(() => {
    onHasChanges?.(hasChanges);
  }, [hasChanges]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof SavedSettings>(key: K, value: SavedSettings[K]) =>
    setDraft(prev => ({ ...prev, [key]: value }));
  const { timezone: selectedTimezone, additionalTimezones } = draft;

  // The slot just added, so its picker takes focus.
  const [focusSlot, setFocusSlot] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // TEMPORARY (see CLAUDE.md): manual macOS ScreenCapture TCC repair.
  const [isMac, setIsMac] = useState(false);
  const [isResettingPermissions, setIsResettingPermissions] = useState(false);
  // The steps after a reset stay on the row: a toast is gone before they are read.
  const [permissionsReset, setPermissionsReset] = useState(false);

  const timezoneList = useMemo(() => getTimezoneList(), []);

  // Only macOS installs carry the stale Screen Recording grant, so the reset
  // field is darwin-only. Feature-detected — no-op in a browser.
  useEffect(() => {
    let cancelled = false;
    void getAppInfo().then(info => { if (!cancelled) setIsMac(info.platform === 'darwin'); });
    return () => { cancelled = true; };
  }, []);

  // Detected from the user's IP by `/api/user/timezone` unless they have chosen
  // one here, which is final — see `TimezoneReporter`. The picker is never
  // disabled: it used to be locked until an address was filled in, back when
  // the address was what produced the zone.
  const isAutoDetected = userData?.timezoneSource !== 'manual';

  const handleSelect = useCallback((tz: string) => {
    // Remove any additional timezone that shares the same offset as the new primary
    const newPrimaryOffset = tzOffsetMinutes(tz);
    setDraft(prev => ({
      ...prev,
      timezone: tz,
      additionalTimezones: prev.additionalTimezones.filter(
        addlTz => addlTz === '' || tzOffsetMinutes(addlTz) !== newPrimaryOffset
      ),
    }));
  }, [setDraft]);

  // Each extra clock offers only the zones not already chosen, plus its own.
  const slotOptions = useMemo(
    () => additionalTimezones.map((_, index) => {
      const taken = new Set([selectedTimezone, ...additionalTimezones.filter((_, i) => i !== index)]);
      return timezoneList.filter(t => !taken.has(t.value));
    }),
    [additionalTimezones, selectedTimezone, timezoneList],
  );

  const handleAddAdditionalSlot = () => {
    if (additionalTimezones.length < 2) {
      setFocusSlot(additionalTimezones.length);
      set('additionalTimezones', [...additionalTimezones, '']);
    }
  };

  const handleSelectAdditional = (index: number, tz: string) => {
    set('additionalTimezones', additionalTimezones.map((v, i) => (i === index ? tz : v)));
  };

  const handleRemoveAdditional = (index: number) => {
    setFocusSlot(null);
    set('additionalTimezones', additionalTimezones.filter((_, i) => i !== index));
  };

  const handleCancel = reset;

  /**
   * Mint a one-time link and open Telegram. The link is fetched at click time
   * rather than held in state because it is single-use and expiring — a stale
   * one in a long-lived renderer would just fail.
   *
   * Nothing is written here: the *user doc* changes only when the webhook sees
   * them press Start, which is why the row keeps saying "Connect" until they
   * actually finish. Half-connected is not a state worth inventing.
   */
  const handleTelegramConnect = async () => {
    if (!user) return;
    setTelegramBusy(true);
    try {
      const { url } = (await authFetch('/api/user/telegram-link', { method: 'POST' })) as { url?: string };
      if (!url) throw new Error('No link returned');
      // `setWindowOpenHandler` in the shell turns this into `shell.openExternal`,
      // so it lands in the user's Telegram app rather than in the Electron window.
      window.open(url, '_blank', 'noopener,noreferrer');
      toast.success('Opening Telegram — press Start to finish connecting.');
    } catch (error: unknown) {
      console.error('[AppSettingsForm] telegram connect failed:', error);
      toast.danger('Could not generate your Telegram link. Please try again.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleTelegramDisconnect = async () => {
    if (!user) return;
    setTelegramBusy(true);
    try {
      await authFetch('/api/user/telegram-link', { method: 'DELETE' });
      toast.success('Telegram disconnected. You will no longer receive alerts there.');
    } catch (error: unknown) {
      console.error('[AppSettingsForm] telegram disconnect failed:', error);
      toast.danger('Could not disconnect Telegram. Please try again.');
    } finally {
      setTelegramBusy(false);
    }
  };

  // TEMPORARY (see CLAUDE.md): wipes the stale macOS Screen Recording (TCC)
  // record so the next capture re-prompts against the app's signed identity.
  const handleResetScreenPermissions = async () => {
    const reset = window.electronAPI?.permissions?.resetScreenCapture;
    if (!reset) {
      toast.danger('Your app version does not support this. Please update the app.');
      return;
    }

    setIsResettingPermissions(true);
    try {
      const result = await reset();
      if (!result?.success) throw new Error(result?.error || 'Reset failed');
      // Deliberate user action, so it runs regardless of screenshotBugFixed —
      // this button is the escape hatch for users the automatic reset didn't
      // repair. Latch the flag afterwards so the automatic path stands down and
      // can't re-wipe the grant they are about to give.
      void markScreenshotBugFixed(await user?.getIdToken());
      setPermissionsReset(true);
      toast.success('Screenshot permissions reset');
    } catch (error) {
      console.error('Screen permission reset error:', error);
      toast.danger('Could not reset OS permissions. Please try again.');
    } finally {
      setIsResettingPermissions(false);
    }
  };

  const handleSave = async () => {
    if (!selectedTimezone) return;

    setIsSubmitting(true);

    try {
      const idToken = await user?.getIdToken();
      if (!idToken) throw new Error('Not authenticated');

      const offset = getOffsetForTimezone(selectedTimezone);

      const response = await fetch('/api/user/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          timezone: selectedTimezone,
          timezoneOffset: offset,
          // Saving here is the user choosing, which locks IP detection out of
          // this field for good. The server refuses any other value.
          timezoneSource: 'manual',
          additionalTimezones: additionalTimezones.filter(Boolean),
          notificationPreferences: {
            desktopEnabled: draft.desktopEnabled,
            soundEnabled: draft.soundEnabled,
            shiftReminders: draft.shiftReminders,
            screenshotNotifications: draft.screenshotNotifications,
          },
          timerWidgetEnabled: draft.timerWidgetEnabled,
        }),
      });

      // A non-JSON error body (an HTML 500, a proxy 502) must not replace the real failure.
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update');
      }

      markSaved({ ...draft, additionalTimezones: additionalTimezones.filter(Boolean) });
      toast.success('Changes saved');
    } catch (error) {
      console.error('Save error:', error);
      toast.danger(error instanceof Error ? error.message : 'Failed to save changes');
    } finally {
      setIsSubmitting(false);
    }
  };

  // `loading` is false while the first snapshot is still on its way, so the
  // skeleton holds until the doc arrives or the listener reports a failure.
  if (loading || (!userData && !loadFailed)) return <FormSkeleton rows={['field', 'line']} />;

  // The user snapshot failed (`useUserData` has no retry of its own). Showing
  // the form anyway would offer defaults as if they were saved (§4.6).
  if (!userData) {
    return (
      <PageEmptyState
        tone="danger"
        icon={CircleAlert}
        title="Couldn't load your settings"
        description="Check your connection, then reload the app to try again."
        action={<Button variant="secondary" onPress={() => window.location.reload()}>Reload</Button>}
      />
    );
  }

  return (
    <div className="flex flex-col">
      <FormSection
        title="Time zone"
        description={
          <div className="flex flex-col gap-2">
            <p>
              This is the time zone in which your shifts will be displayed. When coordinating with management staff, please keep in mind their respective time zones, which may include SAST (GMT+2), PHT (GMT+8), and UTC (GMT+0).
            </p>
            <p>
              {isAutoDetected
                ? 'Detected automatically from your location. Choosing one here keeps it fixed, even if you travel.'
                : 'Set by you, so it stays fixed — automatic detection will not change it.'}
            </p>
          </div>
        }
      >
        <TimezoneComboBox
          label="Time zone"
          items={timezoneList}
          value={selectedTimezone}
          onChange={handleSelect}
        />
      </FormSection>

      <FormSection
        title="Additional clocks"
        description="Show up to two more time zones on the clock on Home."
      >
        {additionalTimezones.map((tz, index) => (
          <div key={index} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <TimezoneComboBox
                label={`Additional clock ${index + 1}`}
                items={slotOptions[index]}
                value={tz}
                onChange={v => handleSelectAdditional(index, v)}
                autoFocus={focusSlot === index}
              />
            </div>
            <Button
              variant="ghost"
              isIconOnly
              aria-label={`Remove additional clock ${index + 1}`}
              onPress={() => handleRemoveAdditional(index)}
            >
              <X className="size-4" />
            </Button>
          </div>
        ))}

        {additionalTimezones.length < 2 && (
          <Button variant="outline" className="self-start" onPress={handleAddAdditionalSlot}>
            <Plus className="size-4" />
            Add time zone ({additionalTimezones.length}/2)
          </Button>
        )}
      </FormSection>

      <FormSection title="Notifications">
        <SwitchRow label="Desktop notifications" isSelected={draft.desktopEnabled} onChange={v => set('desktopEnabled', v)} />
        <SwitchRow label="Notification sound" isSelected={draft.soundEnabled} onChange={v => set('soundEnabled', v)} />
        <SwitchRow
          label="Screenshot notifications"
          isSelected={draft.screenshotNotifications}
          onChange={v => set('screenshotNotifications', v)}
        />

        {/* Telegram.
            Deliberately outside the form's dirty/Save model, like the screenshot
            permission reset below: connecting is a round trip through another
            app, and disconnecting takes effect server-side immediately. There is
            nothing here that "Save Changes" could meaningfully commit.

            Disconnecting is the real opt-out promised by the linking message —
            `resolveChatIds` reads the chat id off this field, so removing it
            genuinely stops delivery rather than just hiding a badge. */}
        <div className="border-t border-separator pt-5">
          <ActionRow
            label="Telegram alerts"
            description={
              <>
                {telegramUsername
                  ? `Connected as @${telegramUsername}. Important alerts are also sent there.`
                  : telegramLinked
                    ? 'Connected. Important alerts are also sent there.'
                    : 'Get important alerts on Telegram. Connecting opens Telegram; press Start there to finish.'}
                {' '}This takes effect straight away.
              </>
            }
            action={
              <Button
                variant={telegramLinked ? 'danger-soft' : 'secondary'}
                onPress={telegramLinked ? handleTelegramDisconnect : handleTelegramConnect}
                isDisabled={telegramBusy}
                isPending={telegramBusy}
              >
                {telegramBusy
                  ? (telegramLinked ? 'Disconnecting…' : 'Connecting…')
                  : telegramLinked
                    ? 'Disconnect'
                    : 'Connect Telegram'}
              </Button>
            }
          />
        </div>
      </FormSection>

      <FormSection title="Desktop app">
        {/* Always-visible session timer (macOS menu bar / Windows docked HUD) */}
        <SwitchRow
          label="Timer widget"
          description="Shows your session timer while you're clocked in: in the menu bar on macOS, or above the system tray on Windows. On a break it shows the time left."
          isSelected={draft.timerWidgetEnabled}
          onChange={v => set('timerWidgetEnabled', v)}
        />

        {/* TEMPORARY (see CLAUDE.md): macOS screen-recording permission repair */}
        {isMac && (
          <div className="border-t border-separator pt-5">
            <ActionRow
              label="Reset screenshot permissions"
              description={permissionsReset
                ? 'Done. When macOS next asks for screen recording access, allow it, then quit and reopen the app.'
                : "If macOS keeps asking for screen recording access that is already on, clear the saved permission here. You'll grant it once more and it will stick. Needs app version 0.8.2 or later. This takes effect straight away."}
              action={
                <Button
                  variant="secondary"
                  onPress={handleResetScreenPermissions}
                  isDisabled={isResettingPermissions}
                  isPending={isResettingPermissions}
                >
                  {isResettingPermissions ? 'Resetting…' : 'Reset OS permissions'}
                </Button>
              }
            />
          </div>
        )}
      </FormSection>

      <SaveBar
        dirty={hasChanges}
        saving={isSubmitting}
        blockedReason={selectedTimezone ? undefined : 'Choose a time zone to save your changes.'}
        onCancel={handleCancel}
        onSave={handleSave}
      />
    </div>
  );
}
