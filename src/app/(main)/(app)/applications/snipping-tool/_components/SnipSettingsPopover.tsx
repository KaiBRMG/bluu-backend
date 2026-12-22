'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Settings2 } from 'lucide-react';
import { Button, Description, Label, ListBox, Popover, Select, Switch, toast } from '@heroui/react';
import { auth } from '@/firebase-config';
import {
  DEFAULT_SNIP_SHORTCUT,
  SNIP_RETENTION_OPTIONS,
  type SnipRetention,
  type SnipSettings,
} from '@/lib/snips';
import { SHORTCUT_RECORDER_ID, ShortcutRecorder } from './ShortcutRecorder';
import { SnipMicrophoneField } from './SnipMicrophoneField';

/**
 * The settings card behind the page's gear button.
 *
 * A `Popover`, not a dialog (REDESIGN.md §4.7: don't reach for a modal first). These
 * are preferences a user adjusts while looking at their snips, not a task that
 * deserves to take the screen.
 *
 * **Every change saves immediately**, with no Save button. The toggles arm
 * native surfaces (a tray item, a global accelerator) whose effect is instantly
 * visible outside the app, so a staged edit would leave the setting and the
 * machine disagreeing until the user found the button.
 */
export function SnipSettingsPopover({
  settings,
  platform,
}: {
  /** The live value off the `users/{uid}` snapshot. It is the authority: the
   *  draft below exists only for the moment a save is in flight. */
  settings: SnipSettings;
  platform: 'darwin' | 'other';
}) {
  // Local mirror so a toggle flips under the cursor rather than after a round
  // trip, reconciled from the prop whenever the server's answer lands.
  const [draft, setDraft] = useState(settings);
  // WHICH field is saving, not whether one is. A single boolean disabled all
  // four controls on any save, so changing retention froze the shortcut and
  // both switches for a round trip that had nothing to do with them.
  const [savingKey, setSavingKey] = useState<keyof SnipSettings | null>(null);

  // CONTENT-compared, not identity-compared — the `usePermissions` pattern.
  // `settings` is memoised on `userData?.snipSettings`, a nested object off the
  // `onSnapshot` payload, so its identity changes every time anything rewrites
  // `users/{uid}` — and presence does that every ten minutes. Keying this
  // effect on the object alone re-set the draft on a timer, which at best was
  // wasted renders and at worst stomped an in-flight optimistic edit with the
  // pre-save value. The page above this one documents avoiding exactly this
  // trap (rule 9i); this is the other half of it.
  // Every field in `SnipSettings` belongs in here. One left out is a field
  // whose change made in another window — or on the capture bar, which is how
  // the microphone ones are set — never reconciles the draft.
  const fingerprint = `${settings.trayIconEnabled}|${settings.shortcutEnabled}|${settings.shortcut}|${settings.retention}|${settings.systemAudioEnabled}|${settings.autoCopyEnabled}|${settings.micEnabled}|${settings.micDeviceId}`;
  const settingsRef = useRef(settings);
  // A layout effect runs before the effect below in the same commit, so the
  // reconcile always reads this render's settings.
  useLayoutEffect(() => { settingsRef.current = settings; });
  useEffect(() => { setDraft(settingsRef.current); }, [fingerprint]);

  const save = useCallback(
    async (patch: Partial<SnipSettings>) => {
      const key = Object.keys(patch)[0] as keyof SnipSettings;
      let previous: SnipSettings = settingsRef.current;
      // Functional update: `draft` is not a dependency of this callback any
      // more, so the identity of `save` is stable across keystrokes rather
      // than changing on every draft edit.
      setDraft(current => {
        previous = current;
        return { ...current, ...patch };
      });
      setSavingKey(key);
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) throw new Error('Session expired — sign in again.');

        const res = await fetch('/api/snips/settings', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          let message = 'Could not save that setting';
          // Guarded: a non-JSON error body (an HTML 500, a proxy timeout) would
          // otherwise throw a SyntaxError that replaces the real failure.
          try {
            const body = await res.json();
            if (typeof body?.error === 'string' && body.error) message = body.error;
          } catch {}
          throw new Error(message);
        }

        const { settings: saved } = (await res.json()) as { settings: SnipSettings };
        // The snapshot will deliver this within a beat and the effect above will
        // reconcile; applying it here closes the gap in between.
        setDraft(saved);

        // Retention is the one change with a consequence the user cannot see on
        // this card — it re-dates every snip they already have — so it is the
        // one that says what it did.
        if (patch.retention) {
          toast.success(
            patch.retention === 'never'
              ? 'Snips will be kept until you delete them'
              : `Snips will be deleted after ${SNIP_RETENTION_OPTIONS.find(o => o.value === patch.retention)?.label}`,
            { description: 'Applied to snips you already have, counted from when each was taken.' },
          );
        }
      } catch (error) {
        setDraft(previous);
        toast.danger(error instanceof Error ? error.message : 'Could not save that setting');
      } finally {
        setSavingKey(null);
      }
    },
    [],
  );

  const trayLabel = platform === 'darwin' ? 'Menu bar icon' : 'Taskbar tray icon';

  return (
    <Popover>
      <Button isIconOnly variant="secondary" aria-label="Snipping Tool settings">
        <Settings2 className="size-4" />
      </Button>
      <Popover.Content placement="bottom end" className="w-80 p-0">
        <Popover.Dialog aria-label="Snipping Tool settings" className="flex flex-col">
          <Popover.Heading className="border-b border-separator px-4 py-3 text-sm font-semibold">
            Snipping Tool
          </Popover.Heading>

          <div className="flex flex-col gap-4 p-4">
            <SettingSwitch
              label={trayLabel}
              description="One click to start a snip, without opening the app."
              isSelected={draft.trayIconEnabled}
              isDisabled={savingKey === 'trayIconEnabled'}
              onChange={checked => save({ trayIconEnabled: checked })}
            />

            <SettingSwitch
              label="Keyboard shortcut"
              description="Works anywhere on this machine."
              isSelected={draft.shortcutEnabled}
              isDisabled={savingKey === 'shortcutEnabled'}
              onChange={checked => save({ shortcutEnabled: checked })}
            />

            <div className="flex items-start justify-between gap-4">
              <ShortcutRecorder
                value={draft.shortcut}
                platform={platform}
                disabled={savingKey === 'shortcut' || !draft.shortcutEnabled}
                onChange={accelerator => save({ shortcut: accelerator })}
              />
              {draft.shortcut !== DEFAULT_SNIP_SHORTCUT && (
                <Button
                  variant="ghost"
                  size="sm"
                  isDisabled={savingKey === 'shortcut' || !draft.shortcutEnabled}
                  onPress={() => {
                    // This button disappears once the default is back, so
                    // focus moves to the recorder rather than to the body.
                    document.getElementById(SHORTCUT_RECORDER_ID)?.focus();
                    void save({ shortcut: DEFAULT_SNIP_SHORTCUT });
                  }}
                >
                  Reset
                </Button>
              )}
            </div>

            <div className="border-t border-separator pt-4">
              {/* States what turning it OFF costs, because that is the choice
                  being made here — the on state is the one the tool has always
                  had and needs no explaining. */}
              <SettingSwitch
                label="Auto-copy to clipboard"
                description={draft.autoCopyEnabled
                  ? 'The share link is copied as soon as an upload finishes.'
                  : 'Uploads still happen — the link waits on the card until you copy it.'}
                isSelected={draft.autoCopyEnabled}
                isDisabled={savingKey === 'autoCopyEnabled'}
                onChange={checked => save({ autoCopyEnabled: checked })}
              />
            </div>

            {/* Status, not a toggle. The Microphone toggle itself lives on the
                capture bar beside System audio, because narration is a
                per-recording choice; what belongs here is whether this machine
                will allow a microphone at all — the thing a user cannot fix from
                a bar that vanishes the moment they start dragging, and the thing
                they come looking for after a recording came out silent. Renders
                nothing where there is no such permission to read. */}
            <SnipMicrophoneField />

            <div className="border-t border-separator pt-4">
              <Select
                value={draft.retention}
                isDisabled={savingKey === 'retention'}
                onChange={value => { if (value) save({ retention: value as SnipRetention }); }}
                className="w-full"
              >
                <Label>Auto-delete</Label>
                <Select.Trigger>
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                {/* The re-stamp is the consequence a user cannot see from here,
                    and it used to live ONLY in the toast that fires on change —
                    so anyone who set this and looked away never learned it had
                    re-dated their whole library. It is a standing fact about
                    the setting, so it belongs on the card. */}
                <Description>
                  {draft.retention === 'never'
                    ? 'Snips are kept until you delete them.'
                    : 'Snips and their links are deleted permanently once they reach this age. This applies to snips you already have, counted from when each was taken.'}
                </Description>
                <Select.Popover>
                  <ListBox>
                    {SNIP_RETENTION_OPTIONS.map(option => (
                      <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
                        {option.label}
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            </div>
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

/** One switch with its label and a line saying what it does. */
function SettingSwitch({
  label,
  description,
  isSelected,
  isDisabled,
  onChange,
}: {
  label: string;
  description: ReactNode;
  isSelected: boolean;
  isDisabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch isSelected={isSelected} isDisabled={isDisabled} onChange={onChange} className="w-full">
      <Switch.Content className="w-full justify-between">
        {label}
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
      {/* HeroUI indents the description past a leading control; this one trails. */}
      <Description className="ps-0 pe-14">{description}</Description>
    </Switch>
  );
}
