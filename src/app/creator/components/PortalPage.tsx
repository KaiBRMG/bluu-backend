'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ExternalLink, FolderOpen } from 'lucide-react';
import { Avatar, Button, Popover, buttonVariants } from '@heroui/react';
import { useCreatorAuth } from '@/components/CreatorAuthProvider';
import { cn } from '@/lib/utils';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';
import { tapFeedback } from '../lib/haptics';
import { TAP } from '../theme';

/**
 * Every portal screen: the top bar, then one reading column that clears the
 * bottom navigation.
 */
export function PortalPage({ title, heading, intro, children }: {
  /** Named in the top bar on a wide screen. Omit on the home screen. */
  title?: string;
  /** The page's `<h1>`, and whatever sits above it. */
  heading: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PortalHeader title={title} />
      <div className="mx-auto w-full max-w-3xl px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-8 sm:px-6 sm:pt-12 md:pb-16">
        <header className="mb-9">
          {heading}
          {intro && <p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-muted">{intro}</p>}
        </header>
        {children}
      </div>
    </>
  );
}

export const PORTAL_H1 = 'text-balance text-2xl font-semibold tracking-tight sm:text-3xl';

/** A link that leaves the portal, drawn as a button. */
export function ExternalButton({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" onClick={() => tapFeedback()} className={cn(buttonVariants({ variant: 'secondary' }), TAP, className)}>
      {children}
    </a>
  );
}

/**
 * Drive lives here and not on one page: uploading is what the portal
 * coordinates, and a creator who has just finished filming needs the folder
 * from whatever screen they are on.
 */
function PortalHeader({ title }: { title?: string }) {
  const { creatorUser } = useCreatorAuth();
  const driveLink = creatorUser?.driveLink;
  const stageName = creatorUser?.stageName || creatorUser?.displayName || 'Creator';

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-separator bg-background/85 px-2 backdrop-blur-md sm:px-4">
      <Link
        href="/creator/dashboard" aria-label="Creator portal home"
        className="flex h-11 shrink-0 items-center rounded-xl px-2 outline-none focus-visible:ring-2 focus-visible:ring-focus md:hidden"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo/bluu_long.svg" alt="" className="h-5 w-auto" />
      </Link>
      {title && <span className="hidden truncate px-2 text-sm font-medium text-muted sm:block">{title}</span>}

      <div className="ml-auto flex items-center gap-1">
        {driveLink && (
          <ExternalButton href={driveLink} className="px-3">
            <FolderOpen className="size-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline" aria-hidden>Drive</span>
            <span className="sr-only">Open your Google Drive folder</span>
          </ExternalButton>
        )}
        <Popover>
          <Button variant="ghost" aria-label="Account" className={cn(TAP, 'px-2')}>
            {/* Not `CreatorAvatar`: that reads the staff roster, which a creator may not. */}
            <Avatar size="sm">
              {creatorUser?.photoURL && <Avatar.Image src={creatorUser.photoURL} alt="" />}
              <Avatar.Fallback className="text-xs font-medium" style={{ backgroundColor: getAvatarColor(stageName), color: '#fff' }}>
                {getInitials(stageName)}
              </Avatar.Fallback>
            </Avatar>
            <span className="hidden max-w-32 truncate sm:block">{stageName}</span>
          </Button>
          <Popover.Content placement="bottom end" className="w-60">
            <Popover.Dialog className="flex flex-col gap-3">
              <div>
                <Popover.Heading className="truncate">{stageName}</Popover.Heading>
                {creatorUser?.userEmail && <p className="truncate text-xs text-muted">{creatorUser.userEmail}</p>}
              </div>
              {driveLink && (
                <ExternalButton href={driveLink} className="w-full">
                  <FolderOpen className="size-4" aria-hidden /> Google Drive folder <ExternalLink className="ml-auto size-3.5" aria-hidden />
                </ExternalButton>
              )}
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
      </div>
    </header>
  );
}
