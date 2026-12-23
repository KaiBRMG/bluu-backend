'use client';

import { AlertDialog, Button, Spinner } from '@heroui/react';
import type { CloseDecision } from '@/hooks/useGoLoginCloseGuard';

export interface BusyProfile {
  profileId: string;
  name: string;
  /** 'starting' | 'running' | 'stopping' */
  status: string;
}

const STATUS_WORD: Record<string, string> = { stopping: 'Saving', starting: 'Starting' };

/**
 * Shown when a window close is held back because sessions are live.
 *
 * The options depend on what is live:
 *
 * - **Anything open** (`starting`/`running`): *Save & quit* or *Cancel*. There is
 *   deliberately no "close anyway": it would leave an Orbita browser running
 *   that nothing in Bluu is showing.
 * - **Only saving** (`stopping`): *Close when finished*, *Keep window open*, or
 *   *Close anyway*, which says what it costs.
 *
 * No Escape, no outside press and no ✕: each is an unlabelled extra answer to a
 * question whose answers matter. It is a HeroUI overlay so it covers, and takes
 * the keyboard from, any dialog that was already open.
 */
export default function CloseGuard({ profiles, closing, onDecision }: {
  /** Live, so the list shrinks as each profile finishes. */
  profiles: BusyProfile[];
  /** True once a closing option was chosen: the dialog then only reports. */
  closing: boolean;
  onDecision: (decision: CloseDecision) => void;
}) {
  const savingOnly = profiles.every((p) => p.status === 'stopping');
  const count = profiles.length;

  return (
    <AlertDialog.Backdrop isOpen variant="blur" isDismissable={false} isKeyboardDismissDisabled>
      <AlertDialog.Container size="md">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status="warning" />
            <AlertDialog.Heading>
              {savingOnly
                ? `Saving ${count} ${count === 1 ? 'profile' : 'profiles'}`
                : `${count} ${count === 1 ? 'profile is' : 'profiles are'} still open`}
            </AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="flex flex-col gap-4">
            {/* In the operator's terms: "you would be logged out", not "the
                profile has not been committed". */}
            <p>
              {savingOnly
                ? 'Your browsing session (cookies, logins, saved state) is uploading to GoLogin. If it does not finish, that work is lost and the account will be logged out next time it opens.'
                : 'Closing this window will not close the browsers. They keep running, nothing in Bluu will be showing them, and each profile stays locked to this machine until you quit the app.'}
            </p>
            <ul className="max-h-40 divide-y divide-separator overflow-y-auto border-y border-separator">
              {profiles.map((profile) => (
                <li key={profile.profileId} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-foreground">{profile.name}</span>
                  <span className="shrink-0 text-muted">{STATUS_WORD[profile.status] ?? 'Open'}</span>
                </li>
              ))}
            </ul>
            {closing && (
              <p className="flex items-center gap-2 text-foreground" role="status">
                <Spinner size="sm" className="activity-spinner" />
                This window will close on its own once the last profile finishes.
              </p>
            )}
          </AlertDialog.Body>
          {!closing && (
            <AlertDialog.Footer>
              {savingOnly ? (
                <>
                  <Button variant="danger-soft" onPress={() => onDecision('force')} className="mr-auto">
                    Close anyway, lose the session
                  </Button>
                  <Button variant="tertiary" onPress={() => onDecision('cancel')}>Keep window open</Button>
                  <Button onPress={() => onDecision('after-completion')}>Close when finished</Button>
                </>
              ) : (
                <>
                  <Button variant="tertiary" onPress={() => onDecision('cancel')}>Cancel</Button>
                  <Button onPress={() => onDecision('stop-and-close')}>Save &amp; quit</Button>
                </>
              )}
            </AlertDialog.Footer>
          )}
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
