'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, ErrorMessage, FieldError, Input, InputOTP, Label, REGEXP_ONLY_DIGITS, TextField } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { api, ApiError } from './_lib/api';
import { Shell } from './_components/Shell';

const RESEND_COOLDOWN_S = 45;

/**
 * `/training` — the gate. An email address, then the 6-digit code we send it.
 *
 * What is promised is only what is true: training is by invitation, an admin
 * adds people, and nothing says whether a given address was added — the code
 * step reads the same either way, so the page is not an oracle for who is on a
 * list. A visitor who already holds a valid cookie skips straight to Home.
 */
export default function TrainingGatePage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // honeypot — real people never see it
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [confirmResend, setConfirmResend] = useState(false);
  // Set on mount, never during render: a time read at render is frozen into the prerender.
  const mountedAt = useRef(0);

  useEffect(() => {
    mountedAt.current = Date.now();
    let live = true;
    api('/api/training/me')
      .then(() => live && router.replace('/training/home'))
      .catch(() => live && setChecking(false));
    return () => {
      live = false;
    };
  }, [router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/training/request-code', {
        method: 'POST',
        body: { email, website, elapsedMs: Date.now() - mountedAt.current },
      });
      setStep('code');
      setCode('');
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/training/verify-code', { method: 'POST', body: { email, code } });
      router.replace('/training/home');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <Shell width="narrow">
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading…
          </span>
        </div>
      </Shell>
    );
  }

  return (
    <Shell width="narrow">
      <div className="flex flex-1 flex-col justify-center pb-16">
        {step === 'email' ? (
          <form onSubmit={sendCode} noValidate className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Bluu Rock Training</h1>
              <p className="text-base leading-relaxed text-muted">
                Training is by invitation. Enter the email address you were approved with and we will send you a 6-digit
                code. The tests are timed, and your screen is recorded while you sit one, so you will need a laptop or
                desktop computer.
              </p>
            </div>

            <TextField
              fullWidth
              type="email"
              value={email}
              onChange={(v) => { setEmail(v); setError(''); }}
              isInvalid={!!error}
              validationBehavior="aria"
              spellCheck="false"
              // Only where there is a hardware keyboard: on a phone the on-screen one would cover the
              // paragraph above, which is the part that says what this is.
              autoFocus={window.matchMedia('(pointer: fine)').matches}
            >
              <Label>Email</Label>
              <Input inputMode="email" autoComplete="email" autoCapitalize="none" />
              <FieldError><span role="alert">{error}</span></FieldError>
            </TextField>
            {/* Honeypot: off-screen, unfocusable, unlabelled for assistive tech. */}
            {/* eslint-disable-next-line no-restricted-syntax -- a trap for bots, never shown */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
            />

            <Button type="submit" size="lg" className="self-start" isPending={busy} isDisabled={!email.trim()}>
              {busy ? 'Sending…' : 'Continue'}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitCode} noValidate className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Check your email</h1>
              <p className="text-base leading-relaxed text-muted">
                If <span className="break-all text-foreground">{email.trim()}</span> has been approved, we have sent it a
                6-digit code. It can take a minute to arrive.
              </p>
              <p className="text-sm leading-relaxed text-muted">
                Nothing after a few minutes? Check your spam folder, or ask whoever invited you.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="training-code">Code</Label>
              <InputOTP
                id="training-code"
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
                // A code copied with a space or a dash in it still pastes.
                pasteTransformer={(text) => text.replace(/\D/g, '')}
                autoFocus
                value={code}
                onChange={(v) => { setCode(v); setError(''); }}
                isInvalid={!!error}
                aria-invalid={!!error}
                aria-describedby={error ? 'training-code-error' : undefined}
              >
                <InputOTP.Group className="flex-1">
                  {[0, 1, 2].map((i) => <InputOTP.Slot key={i} index={i} className="h-12" />)}
                </InputOTP.Group>
                <InputOTP.Separator />
                <InputOTP.Group className="flex-1">
                  {[3, 4, 5].map((i) => <InputOTP.Slot key={i} index={i} className="h-12" />)}
                </InputOTP.Group>
              </InputOTP>
              {error && <ErrorMessage id="training-code-error" role="alert">{error}</ErrorMessage>}
            </div>

            <div className="flex flex-col items-start gap-3">
              <Button type="submit" size="lg" isPending={busy} isDisabled={code.length !== 6}>
                {busy ? 'Checking…' : 'Sign in'}
              </Button>
              <div className="-ml-3 flex flex-wrap items-center gap-1">
                <Button variant="ghost" isDisabled={busy || cooldown > 0} onPress={() => setConfirmResend(true)} className="tabular-nums">
                  {cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
                </Button>
                <Button
                  variant="ghost"
                  isDisabled={busy}
                  onPress={() => {
                    setStep('email');
                    setError('');
                  }}
                >
                  Use a different email
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Most "it never came" is a spam filter. A new code invalidates nothing the user is waiting on,
          but it does burn a request against the rate limit — so ask them to look first. */}
      <ConfirmDialog
        open={confirmResend}
        status="accent"
        title="Have you checked your spam?"
        body="Codes often land in the spam or junk folder. Please check there for an email from Bluu Rock before asking for a new code."
        cancelLabel="Cancel"
        confirmLabel="I've checked it"
        confirmVariant="primary"
        onCancel={() => setConfirmResend(false)}
        onConfirm={() => {
          setConfirmResend(false);
          void sendCode();
        }}
      />
    </Shell>
  );
}
