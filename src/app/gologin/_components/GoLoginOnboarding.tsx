'use client';

import { useState } from 'react';
import { Check, ExternalLink } from 'lucide-react';
import { Button, Card, FieldError, Form, Input, TextField } from '@heroui/react';
import type { GoLoginOrbitaState } from '@/types/electron';
import OrbitaProgress from './OrbitaProgress';

const SIGN_IN_URL = 'https://app.gologin.com/sign_in';

/**
 * First run: the three things an operator must do before this window has
 * anything to show them.
 *
 * **Nothing else renders until all three are done.** Not a dismissible banner and
 * not a partial list behind a notice — without a personal GoLogin account there
 * are literally no profiles to display, so a list underneath would be an empty
 * state that lies about why it is empty.
 *
 * The steps are shown **all at once, not one at a time.** Step 1 is a long
 * background download and steps 2–3 happen in another application, so a wizard
 * revealing one card at a time would serialise things that are naturally
 * parallel and add several minutes to every new operator's first day.
 *
 * **There is deliberately no link to GoLogin's token page.** Deep-linking
 * `/personalArea/TokenApi` does not work — GoLogin redirects to its dashboard —
 * so a button there would land the operator somewhere that looks wrong and
 * silently blame them for it. The route is described in words instead, and it
 * lives in step 2 rather than step 3: that is the step where they are actually
 * standing inside GoLogin's UI, having just signed in. Step 3 is then only
 * "paste it here", which is the one thing that happens back in this window.
 *
 * The sign-in link goes through `window.open`, which the Electron shell routes to
 * `shell.openExternal` (`setWindowOpenHandler`). GoLogin's own site must not open
 * inside a Bluu window: the operator needs their password manager, and the
 * shell's `will-navigate` guard would bounce it out anyway.
 */
export default function GoLoginOnboarding({
  orbita,
  orbitaSupported,
  orbitaInstalled,
  glEmail,
  joined,
  onDownloadOrbita,
  onSubmitKey,
  onRecheck,
}: {
  orbita: GoLoginOrbitaState;
  orbitaSupported: boolean;
  orbitaInstalled: boolean;
  /** The address the admin granted the seat to. The token must belong to it. */
  glEmail: string;
  /** False while GoLogin's invitation email is unaccepted. */
  joined: boolean;
  onDownloadOrbita: () => void;
  onSubmitKey: (apiKey: string) => Promise<string | null>;
  /**
   * Re-read the seat from the server.
   *
   * Step 2 completes in another application entirely — the operator accepts
   * GoLogin's invitation in their inbox. `joined` was read once on mount and
   * never again, so coming back to this window left the step unticked with
   * nothing on screen to do about it, and the documented remedy was to close and
   * reopen the window. One cheap request replaces that.
   */
  onRecheck: () => Promise<void> | void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const recheck = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await onRecheck();
    } finally {
      setChecking(false);
    }
  };

  const downloading = orbita.phase === 'downloading' || orbita.phase === 'installing';
  const orbitaReady = orbitaInstalled || orbita.phase === 'ready';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const key = apiKey.trim();
    if (!key || saving) return;
    setSaving(true);
    setError(null);
    const message = await onSubmitKey(key);
    if (message) {
      setError(message);
      setSaving(false);
      return;
    }
    // Cleared on success so the key is not left sitting in a form field — and
    // never put into component state anywhere else.
    setApiKey('');
    setSaving(false);
  };

  return (
    <main className="h-full w-full overflow-y-auto bg-background">
      <div className="mx-auto max-w-2xl px-8 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">Set up GoLogin</h1>
        <p className="mt-1 text-sm text-muted">Three things, in any order. Your profiles appear here once they are done.</p>

        <ol className="mt-8 flex flex-col gap-4">
          <Step index={1} title="Install the Orbita browser" done={orbitaReady}>
            {!orbitaSupported ? (
              <p>This version of the desktop app cannot install Orbita. Update Bluu, then reopen this window.</p>
            ) : orbitaReady ? (
              <p>Installed and ready.</p>
            ) : downloading ? (
              <OrbitaProgress state={orbita} />
            ) : (
              <>
                <p>GoLogin profiles run in their own browser. It is a large download.</p>
                {orbita.phase === 'failed' && (
                  <p className="text-danger-soft-foreground" role="alert">
                    {orbita.error || 'The download failed. Try again.'}
                  </p>
                )}
                <Button size="sm" className="self-start" onPress={onDownloadOrbita}>Download</Button>
              </>
            )}
          </Step>

          <Step index={2} title="Sign in to GoLogin" done={joined}>
            <p>
              You have been added to the workspace as{' '}
              <span className="font-medium text-foreground">{glEmail || 'your work address'}</span>.
              {joined ? ' Sign in with that account.' : ' Accept the invitation in your inbox first, then sign in.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onPress={() => window.open(SIGN_IN_URL, '_blank')}>
                Open GoLogin
                <ExternalLink className="size-3.5" aria-hidden />
              </Button>
              {!joined && (
                <Button variant="ghost" size="sm" isPending={checking} onPress={() => void recheck()}>
                  I&rsquo;ve accepted it
                </Button>
              )}
            </div>
            {/* Said here because this is where the reader is standing inside
                GoLogin. There is deliberately no link: see the header above. */}
            <p className="border-t border-separator pt-3">
              Once you are signed in, open <strong className="font-medium text-foreground">API &amp; MCP</strong>{' '}
              in GoLogin&rsquo;s left-hand menu and create a new API token. Use the address above: a token from
              any other account will be rejected.
            </p>
          </Step>

          <Step index={3} title="Paste your API token">
            <p>Bluu uses it to list your profiles and to open them on this machine.</p>
            <Form validationBehavior="aria" onSubmit={(e) => void submit(e)} className="flex items-start gap-2">
              <TextField
                fullWidth variant="secondary" aria-label="GoLogin API token" isInvalid={!!error} isDisabled={saving}
                // A live credential, on a window that is routinely on a shared screen.
                type="password" autoComplete="off" spellCheck="false" value={apiKey} onChange={setApiKey}
              >
                <Input placeholder="Paste your API token" />
                <FieldError>{error}</FieldError>
              </TextField>
              <Button type="submit" isDisabled={!apiKey.trim()} isPending={saving}>Save</Button>
            </Form>
            <p className="text-xs">
              Your token is stored encrypted and is only ever used to open profiles on your own machine. It is
              never shown back to you or to anyone else.
            </p>
          </Step>
        </ol>
      </div>
    </main>
  );
}

/** One step. Only the first two can tick: the last is done when this whole screen goes. */
function Step({ index, title, done, children }: {
  index: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Card className="flex-row items-start gap-4">
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
            done ? 'bg-success-soft text-success-soft-foreground' : 'bg-default text-muted'
          }`}
          aria-hidden
        >
          {done ? <Check className="size-3.5" /> : index}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm text-muted">
          <h2 className="font-medium leading-6 text-foreground">
            {title}{done && <span className="sr-only"> (done)</span>}
          </h2>
          {children}
        </div>
      </Card>
    </li>
  );
}
