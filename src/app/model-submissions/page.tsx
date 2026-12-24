'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';
import { Button, Card, ErrorMessage, Label, ProgressBar, Spinner } from '@heroui/react';
import { ActionBar } from '@/components/public/ActionBar';
import { BrandLogo } from '@/components/public/BrandLogo';
import { QuestionGroup, TextQuestion } from '@/components/public/FormFields';
import { focusFirstError } from '@/components/public/focusFirstError';
import { sendError } from '@/components/public/sendError';
import {
  MAX_BODY_PHOTOS,
  MAX_EARNINGS_PHOTOS,
  MAX_SELFIES,
  MIN_BODY_PHOTOS,
  MIN_SELFIES,
  composeWhatsApp,
  fieldErrors,
  stepSchemas,
  submissionSchema,
  type StepId,
} from '@/lib/modelSubmissions';
import type { Sexuality } from '@/types/modelSubmission';
import { AboutStep } from './_components/AboutStep';
import { InfoStep } from './_components/InfoStep';
import { PhotoUploader, type PhotoSlot } from './_components/PhotoUploader';
import { SampleEarnings } from './_components/SampleEarnings';
import { ThankYou } from './_components/ThankYou';
import { CLEARS_ERRORS, EMPTY_FORM, dialCodeOf, firstStepWithError, type FormState } from './_lib/form';
import { guessCountryCode } from './_lib/guessCountry';

// ─── Step definitions ────────────────────────────────────────────────────────

const STEP_COPY: Record<StepId, { heading: string; blurb: string }> = {
  info: {
    heading: 'Let’s start with you',
    blurb: 'A few short questions. It takes about three minutes.',
  },
  about: {
    heading: 'A bit more about you',
    blurb: 'Where you are, and where people can already find you.',
  },
  onlyfans: {
    heading: 'Your OnlyFans account',
    blurb: 'So we can see what you’ve built already.',
  },
  photos: {
    heading: 'Photos',
    blurb: 'Recent, clear, and unedited. This is the part we look at closest.',
  },
};

// ─── Crash recovery ──────────────────────────────────────────────────────────

interface Draft {
  form: FormState;
  stepIndex: number;
  session: { sessionId: string; token: string } | null;
  selfies: PhotoSlot[];
  bodyPhotos: PhotoSlot[];
  earnings: PhotoSlot[];
  startedAt: number;
}

/**
 * The in-progress application, held in module scope so it survives this
 * component being torn down and remounted by `error.tsx`'s `reset()`.
 *
 * DELIBERATELY IN MEMORY, NOT IN STORAGE. This is the most sensitive data the
 * project collects — legal name, email, age, city, sexuality, photographs — and
 * `model-submissions.md` already holds the line that applicant details must not
 * land on disk (the review queue caches opened records in memory for the same
 * reason). Module scope buys back exactly the case that hurt us, a render crash
 * inside a live tab, and buys nothing else: a reload or a closed tab starts
 * clean, which for this data is the correct trade rather than a shortcoming.
 *
 * It holds the `session` too, which is not an optimisation. Photos upload
 * against a session id and `resolvePhotos` only honours ids that session was
 * issued — so re-opening a session after a crash would silently orphan every
 * photo already uploaded, and burn a per-IP session slot doing it.
 */
let draft: Draft | null = null;

export default function ModelSubmissionsPage() {
  // Read once, at first render — the effect below overwrites `draft` immediately.
  const [recovered] = useState(() => draft);

  const [form, setForm] = useState<FormState>(() => recovered?.form ?? EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stepIndex, setStepIndex] = useState(() => recovered?.stepIndex ?? 0);

  const [selfies, setSelfies] = useState<PhotoSlot[]>(() => recovered?.selfies ?? []);
  const [bodyPhotos, setBodyPhotos] = useState<PhotoSlot[]>(() => recovered?.bodyPhotos ?? []);
  const [earnings, setEarnings] = useState<PhotoSlot[]>(() => recovered?.earnings ?? []);

  const [session, setSession] = useState<{ sessionId: string; token: string } | null>(
    () => recovered?.session ?? null,
  );
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedName, setSubmittedName] = useState<string | null>(null);

  /** Honeypot. Hidden from people; scripts fill it in. */
  const [website, setWebsite] = useState('');
  // Stamped on mount, not at render: reading the clock during render makes the
  // page unprerenderable. 0 until then, which only ever reads as "took a long
  // time" — never as the bot-fast path.
  const startedAt = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    // Clear the error the moment they start fixing it, not on the next submit.
    setErrors((prev) => {
      const keys = CLEARS_ERRORS[key] ?? [key];
      if (!keys.some((k) => prev[k])) return prev;
      const next = { ...prev };
      for (const k of keys) next[k] = '';
      return next;
    });
  }, []);

  // Pre-select the WhatsApp country from the browser's own time zone — no
  // request, no library. Runs in an effect, not during render: it reads browser
  // globals, and it must not fight a draft recovered from a crash or a choice
  // the applicant has already made.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the time zone is the browser's; the prerendered page cannot know it
    setForm((prev) => {
      if (prev.whatsappCountry) return prev;
      const guess = guessCountryCode();
      return guess ? { ...prev, whatsappCountry: guess } : prev;
    });
  }, []);

  // Open a submission session up front, so photos can start uploading the
  // instant they're picked rather than waiting on a round trip at step 4.
  useEffect(() => {
    // Recovered from a crash: the session — and every photo already uploaded
    // against it — is still good. Opening a second one would strand them.
    if (session) return;

    let cancelled = false;
    // Keep the original stamp on recovery or a retry, so neither a crash nor a dropped line can restart the clock
    // and push a genuine applicant under MIN_FILL_SECONDS on resubmit.
    startedAt.current ||= recovered?.startedAt || Date.now();
    (async () => {
      try {
        const res = await fetch('/api/model-submissions/session', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not open the form.');
        if (!cancelled) setSession({ sessionId: data.sessionId, token: data.token });
      } catch (error) {
        if (!cancelled) {
          setSessionError(sendError(error, 'Could not open the form.'));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, recovered, sessionAttempt]);

  // A failed session used to be final: the photo step never opened, and the only
  // way on was a reload, which empties the form.
  const retrySession = () => {
    setSessionError(null);
    setSessionAttempt((n) => n + 1);
  };

  // Keep the recovery copy current. Dropped once the application is in — past
  // that point there is nothing to recover and no reason to still hold it.
  useEffect(() => {
    draft =
      submittedName === null
        ? {
            form,
            stepIndex,
            session,
            selfies,
            bodyPhotos,
            earnings,
            startedAt: startedAt.current,
          }
        : null;
  }, [form, stepIndex, session, selfies, bodyPhotos, earnings, submittedName]);

  const steps = useMemo<StepId[]>(
    () => (form.hasOnlyFans ? ['info', 'about', 'onlyfans', 'photos'] : ['info', 'about', 'photos']),
    [form.hasOnlyFans],
  );
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLast = stepIndex === steps.length - 1;

  const doneIds = (slots: PhotoSlot[]) =>
    slots.filter((s) => s.status === 'done' && s.id).map((s) => s.id as string);

  const whatsappDialCode = dialCodeOf(form.whatsappCountry);

  const payload = useMemo(
    () => ({
      name: form.name,
      email: form.email,
      telegram: form.telegram,
      // Composed by the shared module, so the value validated here is the exact
      // string the server will validate and store.
      whatsapp: composeWhatsApp(whatsappDialCode, form.whatsappNumber),
      // Left as null / undefined when unanswered so zod reports "choose an
      // option" rather than silently validating a made-up default.
      hasOnlyFans: form.hasOnlyFans,
      age: form.age === '' ? undefined : Number(form.age),
      country: form.country,
      city: form.city,
      sexuality: form.sexuality as Sexuality,
      socialInstagram: form.socialInstagram,
      socialTwitter: form.socialTwitter,
      socialReddit: form.socialReddit,
      socialOther: form.socialOther,
      trialLink: form.trialLink,
      selfieIds: doneIds(selfies),
      bodyPhotoIds: doneIds(bodyPhotos),
      earningsPhotoIds: doneIds(earnings),
    }),
    [form, whatsappDialCode, selfies, bodyPhotos, earnings],
  );

  // Move focus to the new step's heading so keyboard and screen-reader users
  // land where the content changed instead of at the top of the document.
  const focusHeading = () => {
    window.requestAnimationFrame(() => {
      headingRef.current?.focus();
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const goBack = () => {
    setErrors({});
    setStepIndex((i) => Math.max(0, i - 1));
    focusHeading();
  };

  const uploadsInFlight =
    [...selfies, ...bodyPhotos, ...earnings].some((s) => s.status === 'uploading');

  /** Answers refused on submit can be steps back: go to the first one. */
  const showRefused = (refused: Record<string, string>) => {
    const at = firstStepWithError(steps, refused);
    if (at >= 0) setStepIndex(at);
    setErrors(refused);
    focusFirstError();
  };

  const handleNext = async () => {
    const result = stepSchemas[step].safeParse(payload);
    if (!result.success) {
      setErrors(fieldErrors(result.error));
      focusFirstError();
      return;
    }
    setErrors({});

    // Never leave a step — or submit — with photos still in the air. The button
    // is already disabled while this is true; this is the belt to that pair of
    // braces, covering an upload that starts between render and tap.
    if (uploadsInFlight) {
      setSubmitError('Hang on — your photos are still uploading.');
      return;
    }
    setSubmitError(null);

    if (!isLast) {
      setStepIndex((i) => i + 1);
      focusHeading();
      return;
    }

    if (!session) {
      setSubmitError(sessionError ?? 'Still connecting. Give it a second and try again.');
      return;
    }

    const full = submissionSchema.safeParse(payload);
    if (!full.success) {
      showRefused(fieldErrors(full.error));
      setSubmitError('Something needs fixing before we can send this.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/model-submissions/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          token: session.token,
          website,
          elapsedMs: Date.now() - startedAt.current,
          fields: payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.fields) showRefused(data.fields);
        throw new Error(data.error || 'Submission failed. Please try again.');
      }
      setSubmittedName(form.name.trim());
    } catch (error) {
      setSubmitError(sendError(error, 'Submission failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedName !== null) {
    return (
      <main translate="no" className="notranslate">
        <ThankYou name={submittedName} />
      </main>
    );
  }

  const stepProps = { form, errors, set };

  return (
    // `translate="no"` is also set on <html> by <NoTranslate />, which is what
    // actually covers React Aria's portalled overlays. This static pair is the
    // belt to that brace: it applies in the server-rendered markup, before
    // hydration has had a chance to run the effect.
    <main translate="no" className="notranslate mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 sm:px-8">
      <header className="flex flex-col gap-5 pt-10 pb-8 sm:pt-14">
        <BrandLogo className="h-11" />
        <p className="flex items-start gap-2 text-sm text-muted">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          All information is confidential and is never shared externally.
        </p>
      </header>

      <ProgressBar value={stepIndex + 1} maxValue={steps.length} valueLabel={`${stepIndex + 1} of ${steps.length}`} size="sm" className="pb-9">
        <Label className="text-muted">Step</Label>
        <ProgressBar.Output className="text-muted" />
        <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
      </ProgressBar>

      <div key={step} className="onboard-rise flex flex-1 flex-col pb-48">
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold text-balance outline-none">
          {STEP_COPY[step].heading}
        </h1>
        <p className="mt-2 max-w-[46ch] leading-relaxed text-muted">{STEP_COPY[step].blurb}</p>

        <div className="mt-8 flex flex-col gap-7">
          {step === 'info' && <InfoStep {...stepProps} />}

          {step === 'about' && (
            <AboutStep
              {...stepProps}
              onHasOnlyFans={(yes) => {
                set('hasOnlyFans', yes);
                // The OnlyFans step appears or disappears behind them; never let
                // the index point past the end.
                setStepIndex((i) => Math.min(i, yes ? 3 : 2));
              }}
            />
          )}

          {step === 'onlyfans' && session && (
            <>
              <TextQuestion
                label="1-month free trial link"
                hint="So we can view your account."
                optional
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="onlyfans.com/action/trial/…"
                value={form.trialLink}
                onChange={(v) => set('trialLink', v)}
                error={errors.trialLink}
              />
              <QuestionGroup
                label="Last 4 months of earnings"
                hint={`Up to ${MAX_EARNINGS_PHOTOS} screenshots from your OnlyFans statements page.`}
                optional
              >
                <PhotoUploader
                  kind="earnings"
                  slots={earnings}
                  onChange={setEarnings}
                  max={MAX_EARNINGS_PHOTOS}
                  sessionId={session.sessionId}
                  token={session.token}
                  addLabel="Add earnings screenshot"
                />
                <SampleEarnings />
              </QuestionGroup>
            </>
          )}

          {step === 'photos' && session && (
            <>
              <QuestionGroup
                label="Recent selfies"
                hint={`At least ${MIN_SELFIES}. Clear and unedited — no filters.`}
                error={payload.selfieIds.length < MIN_SELFIES ? errors.selfieIds : undefined}
              >
                <PhotoUploader
                  kind="selfie"
                  slots={selfies}
                  onChange={setSelfies}
                  min={MIN_SELFIES}
                  max={MAX_SELFIES}
                  sessionId={session.sessionId}
                  token={session.token}
                  addLabel="Add a selfie"
                />
              </QuestionGroup>
              <QuestionGroup
                label="Recent body photos"
                hint={`At least ${MIN_BODY_PHOTOS}. Full length, good light, unedited.`}
                error={payload.bodyPhotoIds.length < MIN_BODY_PHOTOS ? errors.bodyPhotoIds : undefined}
              >
                <PhotoUploader
                  kind="body"
                  slots={bodyPhotos}
                  onChange={setBodyPhotos}
                  min={MIN_BODY_PHOTOS}
                  max={MAX_BODY_PHOTOS}
                  sessionId={session.sessionId}
                  token={session.token}
                  addLabel="Add a body photo"
                />
              </QuestionGroup>
            </>
          )}

          {(step === 'photos' || step === 'onlyfans') && !session && (
            sessionError ? (
              <Card role="alert" className="items-start gap-3 text-sm">
                <p>{sessionError} Your answers are still here.</p>
                <Button variant="secondary" onPress={retrySession}>Try again</Button>
              </Card>
            ) : (
              <Card role="status" className="flex-row items-center gap-3 text-sm text-muted">
                <Spinner size="sm" className="activity-spinner" />
                Connecting…
              </Card>
            )
          )}
        </div>

        {/* Honeypot — off-screen rather than display:none, which some bots skip. */}
        <div aria-hidden className="pointer-events-none absolute -left-[9999px] size-0 opacity-0">
          <label htmlFor="website">Website</label>
          {/* eslint-disable-next-line no-restricted-syntax -- a trap for scripts, which look for an ordinary field; people never meet it */}
          <input
            id="website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>
      </div>

      <ActionBar>
        {submitError && <ErrorMessage role="alert" className="text-sm">{submitError}</ErrorMessage>}
        <div className="flex items-center gap-3">
          {stepIndex > 0 && (
            <Button size="lg" variant="tertiary" onPress={goBack} isDisabled={submitting}>
              <ArrowLeft className="size-4" aria-hidden />
              Back
            </Button>
          )}
          <Button size="lg" className="flex-1" onPress={() => void handleNext()} isPending={submitting} isDisabled={uploadsInFlight}>
            {submitting || uploadsInFlight ? (
              <>
                <Spinner size="sm" color="current" className="activity-spinner" />
                {submitting ? 'Sending…' : 'Uploading photos…'}
              </>
            ) : isLast ? (
              'Submit application'
            ) : (
              <>
                Continue
                <ArrowRight className="size-4" aria-hidden />
              </>
            )}
          </Button>
        </div>

        {/* Collection notice. This form is the product's main unauthenticated
            write path and it takes photographs of a person, so the privacy
            policy has to be reachable at the point of collection. Only on the
            final step, where the submit button is. */}
        {isLast && (
          <p className="text-center text-xs leading-relaxed text-muted">
            By submitting you confirm you are 18 or over and agree to our{' '}
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm text-link underline underline-offset-2 outline-none focus-visible:status-focused"
            >
              Terms of Use &amp; Privacy Policy
            </a>
            .
          </p>
        )}
      </ActionBar>
    </main>
  );
}
