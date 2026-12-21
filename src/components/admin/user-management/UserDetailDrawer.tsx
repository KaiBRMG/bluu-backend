"use client";

import { useCallback, useState } from 'react';
import type { AccessChange, AdminFullUser, AdminGroup, UserLifecycleResult } from '@/hooks/useAdminUsers';
import UserDetailContent from './UserDetailContent';
import { endDateInfo, personLabel } from './accessFormat';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { isFreelancer } from '@/lib/userAccess';
import { cn } from '@/lib/utils';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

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
  const forceClose = useCallback(() => {
    setIsDirty(false);
    setShowDiscardConfirm(false);
    onClose();
  }, [onClose]);

  // Esc, overlay click and the built-in close button all route through here.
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
  const avatarSeed = user ? user.displayName || fullName || 'User' : 'User';
  const platformLabel =
    user?.appPlatform === 'darwin' ? 'macOS' : user?.appPlatform === 'win32' ? 'Windows' : null;

  return (
    <>
      <Sheet open={!!userId} onOpenChange={handleOpenChange}>
        <SheetContent
          side="right"
          /* 560px, not 500: the record is 25 fields behind seven accordion
             sections, and this window is a desktop app that always has the
             room. Still a Sheet rather than a second pane — the panel owns a
             dirty-state guard that a pane would have to reinvent. */
          className="dark flex w-[560px] max-w-full flex-col gap-0 p-0 sm:max-w-[560px]"
        >
          {/* pr-12 clears the Sheet's built-in close button at top-4 right-4. */}
          <SheetHeader className="flex-row items-center gap-3 border-b border-border-subtle py-4 pr-12 pl-6">
            {user && (
              <Avatar className="size-11 shrink-0" style={{ background: getAvatarColor(avatarSeed) }}>
                {user.photoURL && <AvatarImage src={user.photoURL} alt="" />}
                <AvatarFallback
                  style={{ background: getAvatarColor(avatarSeed), color: '#fff' }}
                >
                  {getInitials(avatarSeed)}
                </AvatarFallback>
              </Avatar>
            )}
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate text-base">{fullName}</SheetTitle>
              <SheetDescription className="truncate text-xs">
                {user ? user.workEmail : 'Select a user to view their record.'}
              </SheetDescription>
              {user && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {isFreelancer(user) && (
                    <span className="shrink-0 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[11px] font-medium text-zinc-300">
                      Freelancer
                    </span>
                  )}
                  {endInfo && (
                    <span className={cn('text-xs tabular-nums', endInfo.tone === 'warn' ? 'text-orange-400' : 'text-zinc-400')}>
                      {endInfo.label}
                    </span>
                  )}
                  {user.appVersion ? (
                    <Badge variant="secondary" className="font-mono text-xs tabular-nums">
                      v{user.appVersion}
                      {platformLabel && <span className="ml-1 opacity-70">{platformLabel}</span>}
                    </Badge>
                  ) : (
                    <span className="text-xs text-zinc-400">App version unknown</span>
                  )}
                </div>
              )}
            </div>
          </SheetHeader>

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
        </SheetContent>
      </Sheet>

      <AlertDialog open={showDiscardConfirm} onOpenChange={setShowDiscardConfirm}>
        <AlertDialogContent className="dark">
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have edits to this record that have not been saved. Closing the panel will lose them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={forceClose}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Discard Changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
