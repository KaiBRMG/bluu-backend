"use client";

import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import {
  Button, ComboBox, Description, Input, Label, ListBox, Skeleton, Switch, toast,
} from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { useAuth } from '@/components/AuthProvider';
import { getTimezoneList, getOffsetForTimezone, TimezoneOption } from '@/lib/timezoneData';
import { markScreenshotBugFixed } from "@/lib/markScreenshotBugFixed";
import { safeTimezone } from '@/lib/utils/timezone';
import { FormSection, SaveBar } from './FormSection';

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

/** A searchable timezone picker. The list is ~400 zones, filtered as you type. */
function TimezoneComboBox({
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
        <Input placeholder="Search timezone or location" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox items={items} renderEmptyState={() => <p className="p-2 text-sm text-muted">No timezones found</p>}>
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
}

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

export default function AppSettingsForm() {
  const { userData, loading } = useUserData();
  const { user } = useAuth();

  // Telegram. Read straight off the live user snapshot, so pressing Start in
  // Telegram flips this row to "Connected" without a refresh — the webhook
  // writes `telegram` on the user doc and `useUserData` is an onSnapshot.
  const telegramLinked = !!userData?.telegram?.userId;
  const telegramUsername = userData?.telegram?.username ?? null;
  const [telegramBusy, setTelegramBusy] = useState(false);

  /**
   * What the server holds, in the form's terms. The form loads from this and
   * reloads only when its *content* changes: the snapshot object changes every
   * ten minutes (presence), and `notificationPreferences` / `additionalTimezones`
   * arrive as fresh objects each time, so keying on them used to throw away
   * switches the user had flipped but not saved.
   */
  const server = useMemo<SavedSettings>(() => {
    const prefs = userData?.notificationPreferences;
    return {
      timezone: userData?.timezone || '',
      // undefined = never set → seed with defaults; [] = user explicitly cleared
      additionalTimezones: userData?.additionalTimezones !== undefined
        ? userData.additionalTimezones
        : getDefaultAdditional(userData?.timezone ?? ''),
      desktopEnabled: prefs?.desktopEnabled !== false,
      soundEnabled: prefs?.soundEnabled !== false,
      // No switch for this one any more, but it is still saved with the rest so
      // a save never overwrites the user's stored value.
      shiftReminders: prefs?.shiftReminders !== false,
      screenshotNotifications: prefs?.screenshotNotifications !== false,
      // Always-visible session timer (macOS menu bar / Windows docked HUD).
      // Absent = never set = on. Only an explicit false switches it off.
      timerWidgetEnabled: userData?.timerWidgetEnabled !== false,
    };
  }, [userData]);
  const serverKey = JSON.stringify(server);

  const [original, setOriginal] = useState<SavedSettings>(server);
  const [draft, setDraft] = useState<SavedSettings>(server);
  const [syncedKey, setSyncedKey] = useState(serverKey);
  // Adjusted during render rather than in an effect, so no frame shows stale values.
  if (serverKey !== syncedKey) {
    setSyncedKey(serverKey);
    setOriginal(server);
    setDraft(server);
  }
  const set = <K extends keyof SavedSettings>(key: K, value: SavedSettings[K]) =>
    setDraft(prev => ({ ...prev, [key]: value }));

  const hasChanges = useMemo(() => JSON.stringify(draft) !== JSON.stringify(original), [draft, original]);
  const { timezone: selectedTimezone, additionalTimezones } = draft;

  // The slot just added, so its picker takes focus.
  const [focusSlot, setFocusSlot] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // TEMPORARY (see CLAUDE.md): manual macOS ScreenCapture TCC repair.
  const [isMac, setIsMac] = useState(false);
  const [isResettingPermissions, setIsResettingPermissions] = useState(false);

  const timezoneList = useMemo(() => getTimezoneList(), []);

  // Only macOS installs carry the stale Screen Recording grant, so the reset
  // field is darwin-only. Feature-detected — no-op in a browser.
  useEffect(() => {
    let cancelled = false;
    window.electronAPI?.app?.getPlatform?.()
      .then(p => { if (!cancelled) setIsMac(p === 'darwin'); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Detected from the user's IP by `/api/user/timezone` unless they have chosen
  // one here, which is final — see `TimezoneReporter`. The picker is never
  // disabled: it used to be locked until an address was filled in, back when
  // the address was what produced the zone.
  const isAutoDetected = userData?.timezoneSource !== 'manual';

  const handleSelect = (tz: string) => {
    // Remove any additional timezone that shares the same offset as the new primary
    const newPrimaryOffset = tzOffsetMinutes(tz);
    setDraft(prev => ({
      ...prev,
      timezone: tz,
      additionalTimezones: prev.additionalTimezones.filter(
        addlTz => addlTz === '' || tzOffsetMinutes(addlTz) !== newPrimaryOffset
      ),
    }));
  };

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

  const handleCancel = () => setDraft(original);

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
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/telegram-link', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { url } = (await res.json()) as { url?: string };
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
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/telegram-link', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
      toast.success('Your OS permissions have been reset. On the next screenshot, you will be prompted to enable this permission again. Please enable it and then Quit & Reopen.');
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

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update');
      }

      const saved = { ...draft, additionalTimezones: additionalTimezones.filter(Boolean) };
      setOriginal(saved);
      setDraft(saved);
      toast.success('Changes saved');
    } catch (error) {
      console.error('Save error:', error);
      toast.danger(error instanceof Error ? error.message : 'Failed to save changes');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-8" aria-busy="true">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="grid gap-x-10 gap-y-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-3 w-40 rounded-md" />
            </div>
            <div className="flex max-w-xl flex-col gap-4">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-6 w-full rounded-md" />
            </div>
          </div>
        ))}
      </div>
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
        description="Select up to 2 extra time zones to display on your home screen clock widget."
      >
        {additionalTimezones.map((tz, index) => {
          // Only zones not already chosen, plus this slot's own.
          const taken = new Set([selectedTimezone, ...additionalTimezones.filter((_, i) => i !== index)]);
          const options = timezoneList.filter(t => !taken.has(t.value));
          return (
            <div key={index} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <TimezoneComboBox
                  label={`Additional clock ${index + 1}`}
                  items={options}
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
          );
        })}

        {additionalTimezones.length < 2 && (
          <Button variant="outline" className="self-start" onPress={handleAddAdditionalSlot}>
            <Plus className="size-4" />
            Add timezone ({additionalTimezones.length}/2)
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
                  ? `Connected as @${telegramUsername}. Important alerts are also sent to you on Telegram.`
                  : telegramLinked
                    ? 'Connected. Important alerts are also sent to you on Telegram.'
                    : 'Get important alerts sent straight to you on Telegram. Connecting opens Telegram — press Start there to finish.'}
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
                  ? 'Working…'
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
          description="Keep your live session timer on screen while you work — in the menu bar on macOS, or in a small bar just above the system tray on Windows. It shows your break time remaining while you are on a break, pauses when you go idle, and disappears entirely once you clock out."
          isSelected={draft.timerWidgetEnabled}
          onChange={v => set('timerWidgetEnabled', v)}
        />

        {/* TEMPORARY (see CLAUDE.md): macOS screen-recording permission repair */}
        {isMac && (
          <div className="border-t border-separator pt-5">
            <ActionRow
              label="Reset screenshot permissions"
              description={
                <>
                  If screenshots keep failing, or macOS keeps asking for screen recording access even though it is already switched on, clear the app&apos;s saved permission here. You will be asked to grant it once more, and it will stick from then on. Requires app version 0.8.2 and later. This takes effect straight away.
                </>
              }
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
        canSave={!!selectedTimezone}
        onCancel={handleCancel}
        onSave={handleSave}
      />
    </div>
  );
}
