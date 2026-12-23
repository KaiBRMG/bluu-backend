'use client';

import { useState } from 'react';
import { ChevronsUpDown, LogOut, MessageSquare, RefreshCw, Settings } from 'lucide-react';
import { Dropdown, Label, Separator } from '@heroui/react';
import { useAppVersion } from '@/hooks/useAppVersion';
import CheckForUpdateDialog from '@/components/CheckForUpdateDialog';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useAccountActions } from './useAccountActions';

/**
 * The user menu at the foot of the sidebar: Settings, Check for Update, Give
 * feedback (moved here from the old Home Welcome card), sign-out. The group name
 * lives here now rather than on a Home card (REDESIGN.md §4.4).
 *
 * The desktop shell's sidebar offers the same four from a native menu
 * (`useShellSidebar`): an item added here belongs in both.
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
  const { signOut, giveFeedback } = useAccountActions();
  // Desktop-only: the version comes from the Electron shell, so it stays empty in a browser.
  const { version: appVersion } = useAppVersion();
  // Mounted lazily — the dialog runs a network check on open.
  const [updateOpen, setUpdateOpen] = useState(false);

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
              else if (key === 'feedback') giveFeedback();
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
