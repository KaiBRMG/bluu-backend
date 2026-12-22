"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ShieldCheck } from 'lucide-react';
import { Button, toast } from '@heroui/react';

import { useAuth } from '@/components/AuthProvider';
import { FormSection, FormSkeleton } from '@/components/settings/FormSection';
import {
  initialFormState, PersonalInfoSections, toFormData, type AddressField, type TopField,
} from '@/components/settings/PersonalInfoSections';
import { useUserData } from '@/hooks/useUserData';
import { validateOnboardingProfile, type PersonalInfoFormData } from '@/lib/validation';

import OnboardingCard, { useAvatarSeed } from '../_components/OnboardingCard';

export default function ProfilePage() {
  const router = useRouter();
  const { user } = useAuth();
  const { userData } = useUserData();
  const avatarSeed = useAvatarSeed();

  const [formData, setFormData] = useState<PersonalInfoFormData>(initialFormState);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const scrollRef = useRef<HTMLFormElement>(null);

  // Bumped by a failed validation, so focus moves after the fields re-render.
  const [focusErrorRequest, setFocusErrorRequest] = useState(0);
  useEffect(() => {
    if (!focusErrorRequest) return;
    const field = scrollRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] [role="spinbutton"]');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  }, [focusErrorRequest]);

  // Link Telegram — same one-time-link flow as the announcement card and
  // Settings → App Settings, duplicated here rather than shared because this
  // one lives inside a form and is never blocking (see the "Skip for now").
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [telegramSkipped, setTelegramSkipped] = useState(false);

  // Submitting is gated on having actually scrolled the form — we're asking for
  // records the user is accountable for, so they should have seen every field.
  const [hasReadThrough, setHasReadThrough] = useState(false);

  const updateScrollProgress = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    // A zero height means the element hasn't been laid out yet. Measuring now
    // would read scrollHeight === clientHeight and latch the gate open before
    // the user has seen anything — wait for a real measurement instead.
    if (el.clientHeight === 0) return;

    const scrollable = el.scrollHeight - el.clientHeight;

    // Genuinely nothing to scroll (a very tall window): there's no reading left
    // to gate on, so unlock rather than trapping the user behind a full bar.
    if (scrollable <= 4) {
      setHasReadThrough(true);
      return;
    }

    if (el.scrollTop >= scrollable - 8) setHasReadThrough(true);
  }, []);

  // Measure only once the fields are on screen: the latch is one-way, and a
  // short loading placeholder would open it for good.
  const ready = !!userData;

  // Re-measure when the form grows (validation errors appear, fonts settle) so
  // the gate cannot open against a stale height.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !ready) return;
    updateScrollProgress();
    const observer = new ResizeObserver(updateScrollProgress);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready, updateScrollProgress]);

  // Seeded once from the user doc: Google gives a display name at signup, and a
  // user who reloads mid-flow gets their answers back.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!userData || hydratedRef.current) return;
    hydratedRef.current = true;
    setFormData(toFormData(userData));
  }, [userData]);

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const setField = (field: TopField, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    clearError(field);
  };

  const setAddress = (field: AddressField, value: string) => {
    setFormData((prev) => ({ ...prev, address: { ...prev.address, [field]: value } }));
    clearError(`address${field.charAt(0).toUpperCase()}${field.slice(1)}`);
  };

  const setCountryCode = useCallback(
    (dialCode: string) => setFormData((prev) => ({ ...prev, countryCode: dialCode })),
    [],
  );

  /**
   * Mint a one-time link and open Telegram. Duplicated from `AnnouncementCard`
   * / `AppSettingsForm` rather than shared: the link is fetched at click time
   * because it is single-use and expiring, and nothing is written locally —
   * the user doc only changes once the webhook sees the user press Start,
   * which is why `userData?.telegram` (not local state) is what flips this
   * section to its connected state.
   */
  const handleTelegramConnect = async () => {
    if (!user) return;
    setTelegramBusy(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/telegram-link', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { url } = (await res.json()) as { url?: string };
      if (!url) throw new Error('No link returned');
      // `setWindowOpenHandler` in the shell turns this into `shell.openExternal`.
      window.open(url, '_blank', 'noopener,noreferrer');
      toast.success('Opening Telegram — press Start to finish connecting.');
    } catch (error: unknown) {
      console.error('[ProfilePage] telegram connect failed:', error);
      toast.danger('Could not generate your Telegram link. Please try again.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting || !user) return;
    // Pressing Enter in a text field submits natively, which would sidestep the
    // disabled button — so the scroll gate is enforced here too.
    if (!hasReadThrough) {
      toast.danger('Please scroll through the whole form before submitting');
      return;
    }

    const validation = validateOnboardingProfile(formData);

    if (!validation.isValid) {
      setErrors(validation.errors);
      toast.danger('Please complete the highlighted fields');
      // Focus the first problem once it has rendered as invalid, so the
      // keyboard and a screen reader land on it too.
      setFocusErrorRequest(n => n + 1);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const idToken = await user.getIdToken();
      const profileRes = await fetch('/api/user/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          displayName: formData.displayName,
          gender: formData.gender,
          DOB: formData.DOB || null,
          address: formData.address,
          contactInfo: {
            phoneNumber: formData.phoneNumber,
            countryCode: formData.countryCode,
            personalEmail: formData.personalEmail,
            emergencyContactName: formData.emergencyContactName,
            emergencyContactNumber: formData.emergencyContactNumber,
            emergencyContactEmail: formData.emergencyContactEmail,
          },
          paymentMethod: formData.paymentMethod,
          paymentInfo: formData.paymentInfo,
          userComments: formData.userComments,
        }),
      });
      if (!profileRes.ok) {
        const data = await profileRes.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save your details');
      }

      // Only now is onboarding complete — the details are the last thing we need.
      // `telegramPromptedAtOnboarding` is set unconditionally here (linked or
      // skipped): either way the user has just been asked, so the in-app
      // announcement that asks the same thing must not repeat it — see
      // `announcementConditionMet` in announcementConfig.ts.
      const flagRes = await fetch('/api/user/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ hasCompletedOnboarding: true, telegramPromptedAtOnboarding: true }),
      });
      if (!flagRes.ok) throw new Error('Failed to complete onboarding');

      router.push('/onboarding/done');
    } catch (err) {
      console.error('[ProfilePage] Failed to submit details:', err);
      toast.danger(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setIsSubmitting(false);
    }
  };

  // Read straight off the live user snapshot, so pressing Start in Telegram
  // flips this section to "Connected" without a refresh.
  const telegramLinked = !!userData?.telegram?.userId;
  const telegramUsername = userData?.telegram?.username ?? null;

  return (
    <OnboardingCard
      path="/onboarding/profile"
      width="wide"
      footer={
        <div className="flex items-center justify-end gap-3">
          {/* A disabled Submit with no stated reason is a dead end. */}
          <p className="mr-auto text-sm text-muted" aria-live="polite">
            {hasReadThrough ? '' : 'Scroll to the end to continue.'}
          </p>
          <Button
            variant="tertiary"
            onPress={() => router.push('/onboarding/permission/notifications')}
            isDisabled={isSubmitting}
          >
            Back
          </Button>
          <Button type="submit" form="onboarding-profile" isDisabled={!hasReadThrough} isPending={isSubmitting}>
            {isSubmitting ? 'Submitting…' : 'Submit details'}
          </Button>
        </div>
      }
    >
      <h1 className="shrink-0 text-lg font-semibold">Your details</h1>
      <p className="mt-1 flex shrink-0 items-start gap-2 text-sm text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        We keep personnel records for payroll, tax and compliance. They are confidential and not
        shared externally.
      </p>

      <form
        id="onboarding-profile"
        onSubmit={handleSubmit}
        onScroll={updateScrollProgress}
        noValidate
        ref={scrollRef}
        // Takes what the card has left. `min-h-0` lets a flex child shrink and
        // scroll; the padding keeps focus rings from being clipped.
        className="-mx-1 mt-5 min-h-0 flex-1 overflow-y-auto px-1 pb-1"
      >
        {userData ? (
          <>
            <PersonalInfoSections
              value={formData}
              errors={errors}
              onField={setField}
              onAddress={setAddress}
              onCountryCode={setCountryCode}
              avatarName={avatarSeed}
              photoURL={userData.photoURL}
              onboarding={{ loginEmail: userData.workEmail ?? '' }}
            />

            <FormSection
              stacked
              title="Link Telegram"
              description="Get important updates and system alerts sent straight to you on Telegram, so you don't need to keep the app open to catch them."
            >
              {telegramLinked ? (
                <p className="flex items-center gap-2 text-sm">
                  <Check className="size-4 text-success" aria-hidden="true" />
                  {telegramUsername ? `Connected as @${telegramUsername}.` : 'Connected.'}
                </p>
              ) : telegramSkipped ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted">
                    Skipped for now. You can link Telegram any time from Settings.
                  </p>
                  <Button variant="secondary" size="sm" onPress={() => setTelegramSkipped(false)}>
                    Link now
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onPress={handleTelegramConnect} isPending={telegramBusy}>
                    {telegramBusy ? 'Working…' : 'Link Telegram'}
                  </Button>
                  <Button variant="ghost" onPress={() => setTelegramSkipped(true)}>
                    Skip for now
                  </Button>
                </div>
              )}
            </FormSection>
          </>
        ) : (
          <FormSkeleton />
        )}
      </form>
    </OnboardingCard>
  );
}
