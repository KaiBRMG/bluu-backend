'use client';

import { useState } from 'react';
import { ChevronsUpDown, LogOut, MessageSquare, RefreshCw, Settings } from 'lucide-react';
import { Dropdown, Label, Separator } from '@heroui/react';
import { auth } from '@/firebase-config';
import { clearPermissionsCache } from '@/lib/permissionsCache';
import { useTimerStatus } from '@/contexts/TimeTrackingContext';
import { useAppVersion } from '@/hooks/useAppVersion';
import CheckForUpdateDialog from '@/components/CheckForUpdateDialog';
import { UserAvatar } from '@/components/people/UserAvatar';

/** The feedback form the old Home "Welcome" card linked to (REDESIGN.md §4.4). */
const FEEDBACK_URL = 'https://forms.gle/wdxoEFSH7GxXo8Wg8';

/**
 * The user menu at the foot of the sidebar: Settings, Check for Update, Give
 * feedback (moved here from the old Home Welcome card), sign-out.
 * Sign-out clocks out and flushes first (the same soft clock-out as app close),
 * so the session never stays open server-side. The group name lives here now
 * rather than on a Home card (REDESIGN.md §4.4).
 *
 * Reads `useTimerStatus`, not the full tracking context, so it does not
 * re-render every second.
 */
export function UserMenu({
  name,
  groupName,
  photoURL,
  collapsed,
}: {
  name: string;
  groupName: string;
  photoURL?: string | null;
  collapsed: boolean;
}) {
  const { clockOutAndFlush } = useTimerStatus();
  // Desktop-only: the version comes from the Electron shell, so it stays empty in a browser.
  const { version: appVersion } = useAppVersion();
  // Mounted lazily — the dialog runs a network check on open.
  const [updateOpen, setUpdateOpen] = useState(false);

  const signOut = async () => {
    try {
      await clockOutAndFlush();
    } catch (error) {
      console.error('Clock-out on sign out failed:', error);
    }
    try {
      clearPermissionsCache();
      localStorage.removeItem('sessionToken');
      await auth.signOut();
    } catch (error) {
      console.error('Sign out error:', error);
    }
  };

  return (
    <>
      <Dropdown>
        <Dropdown.Trigger
          aria-label={`Account menu, ${name}`}
          className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left outline-none transition-colors hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-focus"
        >
          <UserAvatar name={name} photoURL={photoURL} />
          {collapsed ? null : (
            <>
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-sm font-medium">{name}</span>
                <span className="truncate text-xs text-muted">{groupName}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
            </>
          )}
        </Dropdown.Trigger>
        <Dropdown.Popover placement="top start" className="min-w-56">
          <div className="flex items-center gap-2.5 px-3 py-2">
            <UserAvatar name={name} photoURL={photoURL} />
            <div className="grid min-w-0 leading-tight">
              <span className="truncate text-sm font-medium">{name}</span>
              <span className="truncate text-xs text-muted">{groupName}</span>
              {appVersion ? <span className="truncate text-xs text-muted">v{appVersion}</span> : null}
            </div>
          </div>
          <Separator />
          <Dropdown.Menu
            onAction={key => {
              if (key === 'update') setUpdateOpen(true);
              // Opens in the system browser (the shell's window-open handler).
              else if (key === 'feedback') window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer');
              else if (key === 'signout') void signOut();
            }}
          >
            <Dropdown.Item id="settings" textValue="Settings" href="/applications/settings">
              <Settings className="size-4 shrink-0 text-muted" aria-hidden />
              <Label>Settings</Label>
            </Dropdown.Item>
            {/* Always available, on both platforms, clocked in or out — it only
                reads the GitHub releases feed (CheckForUpdateDialog). */}
            <Dropdown.Item id="update" textValue="Check for Update">
              <RefreshCw className="size-4 shrink-0 text-muted" aria-hidden />
              <Label>Check for Update</Label>
            </Dropdown.Item>
            <Dropdown.Item id="feedback" textValue="Give feedback">
              <MessageSquare className="size-4 shrink-0 text-muted" aria-hidden />
              <Label>Give feedback</Label>
            </Dropdown.Item>
            <Dropdown.Item id="signout" textValue="Sign out" variant="danger">
              <LogOut className="size-4 shrink-0 text-danger-soft-foreground" aria-hidden />
              <Label>Sign out</Label>
            </Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>

      {/* Outside the menu on purpose: the menu unmounts its content on close,
          which would tear the dialog down the moment it opened. */}
      {updateOpen ? <CheckForUpdateDialog open={updateOpen} onOpenChange={setUpdateOpen} /> : null}
    </>
  );
}
