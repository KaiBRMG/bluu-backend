"use client";

import { useState } from 'react';
import type { AccessChange, AdminFullUser, AdminGroup, UserLifecycleResult } from '@/hooks/useAdminUsers';
import UserDetailContent from './UserDetailContent';
import { endDateInfo, personLabel } from './accessFormat';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { isFreelancer } from '@/lib/userAccess';
import { Chip, Drawer } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { NO_DRAG } from '@/lib/drawerDrag';

interface UserDetailDrawerProps {
  userId: string | null;
  users: AdminFullUser[];
  groups: AdminGroup[];
  onClose: () => void;
  onUpdateUser: (uid: string, updates: Record<string, unknown>) => Promise<UserLifecycleResult>;
  onRefetch: () => Promise<void>;
  onDeleteUser?: () => Promise<UserLifecycleResult>;
  onChangeAccess: (uid: string, change: AccessChange) => Promise<void>;
  onResendWelcome: (uid: string) => Promise<void>;
  onAddGroupMembers?: (groupId: string, uids: string[]) => Promise<void>;
  onRemoveGroupMember?: (groupId: string, uid: string) => Promise<void>;
}

export default function UserDetailDrawer({
  userId,
  users,
  groups,
  onClose,
  onUpdateUser,
  onRefetch,
  onDeleteUser,
  onChangeAccess,
  onResendWelcome,
  onAddGroupMembers,
  onRemoveGroupMember,
}: UserDetailDrawerProps) {
  const user = userId ? users.find((u) => u.uid === userId) ?? null : null;
  const [isDirty, setIsDirty] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // No reset effect needed: UserDetailContent is keyed by uid, so switching users
  // remounts it and its change-detection reports `false` straight back up.

  /** Close without the guard — for flows that have already committed (archive, delete). */
  const forceClose = () => {
    setIsDirty(false);
    setShowDiscardConfirm(false);
    onClose();
  };

  // Esc, backdrop click and the close button all route through here.
  const handleOpenChange = (open: boolean) => {
    if (open) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  const { timezone } = useViewerTimezone();
  const endInfo = user ? endDateInfo(user, timezone) : null;
  const fullName = user ? personLabel(user) : 'User Details';
  const platformLabel =
    user?.appPlatform === 'darwin' ? 'macOS' : user?.appPlatform === 'win32' ? 'Windows' : null;

  return (
    <>
      <Drawer>
        <Drawer.Backdrop isOpen={!!userId} onOpenChange={handleOpenChange}>
          <Drawer.Content placement="right">
            <Drawer.Dialog {...NO_DRAG} className="w-full max-w-xl">
              <Drawer.CloseTrigger />
              <Drawer.Header className="flex-row items-center gap-3 pr-12">
                {user && <UserAvatar name={user.displayName || fullName} photoURL={user.photoURL} className="size-11 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <Drawer.Heading className="truncate">{fullName}</Drawer.Heading>
                  <p className="truncate text-xs text-muted">{user ? user.workEmail : 'This person is no longer listed.'}</p>
                  {user && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {isFreelancer(user) && <Chip size="sm">Freelancer</Chip>}
                      {endInfo && (
                        <span className={endInfo.tone === 'warn' ? 'text-xs tabular-nums text-warning' : 'text-xs tabular-nums text-muted'}>
                          {endInfo.label}
                        </span>
                      )}
                      {user.appVersion ? (
                        <Chip size="sm" className="font-mono tabular-nums">
                          v{user.appVersion}
                          {platformLabel && ` ${platformLabel}`}
                        </Chip>
                      ) : (
                        <span className="text-xs text-muted">App version unknown</span>
                      )}
                    </div>
                  )}
                </div>
              </Drawer.Header>

              {user && (
                <UserDetailContent
                  key={user.uid}
                  user={user}
                  groups={groups}
                  onAddGroupMembers={onAddGroupMembers}
                  onRemoveGroupMember={onRemoveGroupMember}
                  onUpdateUser={onUpdateUser}
                  onRefetch={onRefetch}
                  onDeleteUser={onDeleteUser}
                  onChangeAccess={onChangeAccess}
                  onResendWelcome={onResendWelcome}
                  onClose={forceClose}
                  onDirtyChange={setIsDirty}
                />
              )}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <ConfirmDialog
        open={showDiscardConfirm}
        title="Discard unsaved changes?"
        body="You have edits to this record that have not been saved. Closing the panel will lose them."
        cancelLabel="Keep Editing"
        confirmLabel="Discard Changes"
        onCancel={() => setShowDiscardConfirm(false)}
        onConfirm={forceClose}
      />
    </>
  );
}
