"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getLocalTimeZone, today } from '@internationalized/date';
import { CircleAlert } from 'lucide-react';
import { Button, toast } from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { useAuth } from '@/components/AuthProvider';
import { validatePersonalInfoForm } from '@/lib/validation';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { FormSkeleton, SaveBar } from './FormSection';
import {
  initialFormState, PersonalInfoSections, toFormData, type AddressField, type TopField,
} from './PersonalInfoSections';
import { useServerDraft } from './useServerDraft';

interface PersonalInfoFormProps {
  onHasChanges?: (hasChanges: boolean) => void;
}

export default function PersonalInfoForm({ onHasChanges }: PersonalInfoFormProps = {}) {
  const { userData, loading, failed: loadFailed } = useUserData();
  const { user } = useAuth();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Bumped by a failed validation, so focus lands on the first flagged field
  // once it has rendered as invalid — the form is long and the save bar sticks
  // to the bottom, so the field may be off screen.
  const formRef = useRef<HTMLDivElement>(null);
  const [focusErrorRequest, setFocusErrorRequest] = useState(0);
  useEffect(() => {
    if (!focusErrorRequest) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusErrorRequest]);

  // The form follows the user doc by content, never by snapshot identity (see `useServerDraft`).
  const serverData = useMemo(() => (userData ? toFormData(userData) : null), [userData]);
  const {
    draft: formData,
    setDraft: setFormData,
    dirty: hasChanges,
    reset,
    markSaved,
  } = useServerDraft(serverData, initialFormState);

  // Tell the page, which guards leaving the tab with unsaved changes.
  useEffect(() => {
    onHasChanges?.(hasChanges);
  }, [hasChanges]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearError = (key: string) => {
    if (!errors[key]) return;
    setErrors(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleInputChange = (field: TopField, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    clearError(field);
  };

  const handleAddressChange = (field: AddressField, value: string) => {
    setFormData(prev => ({
      ...prev,
      address: { ...prev.address, [field]: value },
    }));
    clearError(`address${field.charAt(0).toUpperCase()}${field.slice(1)}`);
  };

  // Stable, so the memoised country picker is not rebuilt on every keystroke.
  // (Validation never flags the dial code, so there is no error to clear.)
  const handleCountryCode = useCallback(
    (dialCode: string) => setFormData(prev => ({ ...prev, countryCode: dialCode })),
    [setFormData],
  );

  const handleCancel = () => {
    reset();
    setErrors({});
  };

  const handleSave = async () => {
    // Validate
    const validation = validatePersonalInfoForm(formData);
    // The picker caps the date at today, but a typed year can still run past it.
    const dobInFuture = formData.DOB > today(getLocalTimeZone()).toString();
    if (!validation.isValid || dobInFuture) {
      setErrors(dobInFuture ? { ...validation.errors, DOB: 'Choose a date in the past.' } : validation.errors);
      setFocusErrorRequest(n => n + 1);
      toast.danger('Fix the highlighted fields to save.');
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const idToken = await user?.getIdToken();
      if (!idToken) throw new Error('Not authenticated');

      // Prepare data for API
      const updateData = {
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
      };

      const response = await fetch('/api/user/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify(updateData),
      });

      // A non-JSON error body (an HTML 500, a proxy 502) must not replace the real failure.
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update');
      }

      // Update original data reference after successful save.
      // Note: the address deliberately does NOT set the timezone any more. It
      // used to, through a country → zone map, which meant anyone who never
      // opened this form had no timezone at all and read every time in the app
      // in UTC. `/api/user/timezone` detects it from the IP instead — see
      // `TimezoneReporter`.
      markSaved({ ...formData });
      toast.success('Changes saved');
    } catch (error) {
      console.error('Save error:', error);
      toast.danger(error instanceof Error ? error.message : 'Failed to save changes');
    } finally {
      setIsSubmitting(false);
    }
  };

  // `loading` is false while the first snapshot is still on its way, so the
  // skeleton holds until the doc arrives or the listener reports a failure.
  if (loading || (!userData && !loadFailed)) return <FormSkeleton />;

  // The user snapshot failed (`useUserData` has no retry of its own). Never
  // show that as a blank form: it reads as "nothing on file" (§4.6).
  if (!userData) {
    return (
      <PageEmptyState
        tone="danger"
        icon={CircleAlert}
        title="Couldn't load your details"
        description="Check your connection, then reload the app to try again."
        action={<Button variant="secondary" onPress={() => window.location.reload()}>Reload</Button>}
      />
    );
  }

  return (
    <div ref={formRef} className="flex flex-col">
      <PersonalInfoSections
        value={formData}
        errors={errors}
        onField={handleInputChange}
        onAddress={handleAddressChange}
        onCountryCode={handleCountryCode}
        avatarName={userData.displayName || formData.displayName}
        photoURL={userData.photoURL}
      />

      <SaveBar
        dirty={hasChanges}
        saving={isSubmitting}
        onCancel={handleCancel}
        onSave={handleSave}
      />
    </div>
  );
}
