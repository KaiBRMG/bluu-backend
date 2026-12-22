"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getLocalTimeZone, parseDate, today } from '@internationalized/date';
import { CircleAlert } from 'lucide-react';
import { FileTrigger } from 'react-aria-components';
import {
  Button, Calendar, ComboBox, DateField, DatePicker, Description, FieldError, Input,
  Label, ListBox, Radio, RadioGroup, TextArea, TextField, toast,
} from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { useAuth } from '@/components/AuthProvider';
import { countryCodes, getFlagEmoji } from '@/lib/countryData';
import { validatePersonalInfoForm, PersonalInfoFormData } from '@/lib/validation';
import { UserAvatar } from '@/components/people/UserAvatar';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { FormSection, FormSkeleton, SaveBar } from './FormSection';
import { useServerDraft } from './useServerDraft';

const initialFormState: PersonalInfoFormData = {
  displayName: '',
  personalEmail: '',
  countryCode: '+1',
  phoneNumber: '',
  gender: '',
  address: {
    street: '',
    city: '',
    state: '',
    zipCode: '',
    country: '',
  },
  DOB: '',
  emergencyContactName: '',
  emergencyContactNumber: '',
  emergencyContactEmail: '',
  paymentMethod: '',
  paymentInfo: '',
  userComments: '',
};

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const GENDERS = ['Male', 'Female', 'Other'];

type TopField = Exclude<keyof PersonalInfoFormData, 'address'>;
type AddressField = keyof PersonalInfoFormData['address'];

interface PersonalInfoFormProps {
  onHasChanges?: (hasChanges: boolean) => void;
}

/** `YYYY-MM-DD` ↔ a CalendarDate, with no timezone in between: the birthday cron reads the stored string's month and day. */
function toCalendarDate(value: string) {
  try {
    return value ? parseDate(value) : null;
  } catch {
    return null;
  }
}

/**
 * The dial-code picker, searchable by country. A dial code can belong to several
 * countries (+1); the flag shown is the first match. The list is keyed by ISO
 * code, not dial code. Memoised: React Aria builds all of its ~230 rows even
 * while it is closed, so it should not rebuild on every keystroke in the form.
 */
const CountryCodePicker = memo(function CountryCodePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (dialCode: string) => void;
}) {
  const selectedKey = useMemo(() => countryCodes.find(c => c.dialCode === value)?.code ?? null, [value]);
  return (
    <ComboBox
      fullWidth
      selectedKey={selectedKey}
      onSelectionChange={key => {
        const country = countryCodes.find(c => c.code === key);
        if (country) onChange(country.dialCode);
      }}
    >
      <Label>Country code</Label>
      <ComboBox.InputGroup>
        <Input placeholder="Search country" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover className="min-w-64">
        <ListBox items={countryCodes}>
          {country => (
            <ListBox.Item
              id={country.code}
              textValue={`${getFlagEmoji(country.code)} ${country.dialCode} ${country.name}`}
            >
              <span aria-hidden>{getFlagEmoji(country.code)}</span>
              <span className="truncate">{country.name}</span>
              <span className="ml-auto text-xs tabular-nums text-muted">{country.dialCode}</span>
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
});

/** The form's view of the user doc. */
function toFormData(userData: NonNullable<ReturnType<typeof useUserData>['userData']>): PersonalInfoFormData {
  return {
    displayName: userData.displayName || '',
    personalEmail: userData.contactInfo?.personalEmail || '',
    countryCode: userData.contactInfo?.countryCode || '+1',
    phoneNumber: userData.contactInfo?.phoneNumber || '',
    gender: userData.gender || '',
    address: {
      street: userData.address?.street || '',
      city: userData.address?.city || '',
      state: userData.address?.state || '',
      zipCode: userData.address?.zipCode || '',
      country: userData.address?.country || '',
    },
    DOB: userData.DOB ? new Date(userData.DOB.seconds * 1000).toISOString().split('T')[0] : '',
    emergencyContactName: userData.contactInfo?.emergencyContactName || '',
    emergencyContactNumber: userData.contactInfo?.emergencyContactNumber || '',
    emergencyContactEmail: userData.contactInfo?.emergencyContactEmail || '',
    paymentMethod: userData.paymentMethod || '',
    paymentInfo: userData.paymentInfo || '',
    userComments: userData.userComments || '',
  };
}

export default function PersonalInfoForm({ onHasChanges }: PersonalInfoFormProps = {}) {
  const { userData, loading, failed: loadFailed } = useUserData();
  const { user } = useAuth();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isRemovingPhoto, setIsRemovingPhoto] = useState(false);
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

  const dobValue = useMemo(() => toCalendarDate(formData.DOB), [formData.DOB]);
  const maxDob = useMemo(() => today(getLocalTimeZone()), []);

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
    const dobInFuture = !!dobValue && dobValue.compare(maxDob) > 0;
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

  const handlePhotoUpload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;

    // Validate file type
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.danger('Invalid file type. Allowed: JPEG, PNG, GIF, WebP');
      return;
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      toast.danger('File too large. Maximum size is 5MB');
      return;
    }

    setIsUploadingPhoto(true);

    // Convert file to base64. The route takes the image as a JSON field today;
    // moving it to a signed upload is an API change, out of scope here.
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const idToken = await user?.getIdToken();
        if (!idToken) throw new Error('Not authenticated');

        const response = await fetch('/api/user/upload-photo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            imageData: reader.result as string,
            contentType: file.type,
          }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.error || 'Failed to upload photo');
        }

        toast.success('Photo updated');
      } catch (error) {
        console.error('Upload error:', error);
        toast.danger(error instanceof Error ? error.message : 'Failed to upload photo');
      } finally {
        setIsUploadingPhoto(false);
      }
    };

    reader.onerror = () => {
      toast.danger('Failed to read file');
      setIsUploadingPhoto(false);
    };

    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = async () => {
    setIsRemovingPhoto(true);

    try {
      const idToken = await user?.getIdToken();
      if (!idToken) throw new Error('Not authenticated');

      const response = await fetch('/api/user/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({ photoURL: null }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Failed to remove photo');
      }

      toast.success('Photo removed');
    } catch (error) {
      console.error('Remove photo error:', error);
      toast.danger(error instanceof Error ? error.message : 'Failed to remove photo');
    } finally {
      setIsRemovingPhoto(false);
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

  const photoName = userData?.displayName || formData.displayName;
  const photoBusy = isUploadingPhoto || isRemovingPhoto;

  /** A plain text field bound to one key of the form. */
  const field = (
    key: TopField,
    label: string,
    opts: { type?: string; placeholder?: string; description?: string; isRequired?: boolean; autoComplete?: string } = {},
  ) => (
    <TextField
      fullWidth
      isRequired={opts.isRequired}
      value={formData[key]}
      onChange={v => handleInputChange(key, v)}
      isInvalid={!!errors[key]}
      validationBehavior="aria"
      type={opts.type}
    >
      <Label>{label}</Label>
      <Input placeholder={opts.placeholder} autoComplete={opts.autoComplete} />
      {opts.description && <Description>{opts.description}</Description>}
      <FieldError>{errors[key]}</FieldError>
    </TextField>
  );

  const addressField = (key: AddressField, label: string, autoComplete: string) => (
    <TextField fullWidth value={formData.address[key]} onChange={v => handleAddressChange(key, v)}>
      <Label>{label}</Label>
      <Input autoComplete={autoComplete} />
    </TextField>
  );

  return (
    <div ref={formRef} className="flex flex-col">
      <FormSection title="Profile" description="How you appear to colleagues across the app.">
        <div className="flex items-center gap-4">
          <UserAvatar name={photoName} photoURL={userData?.photoURL} className="size-20 text-2xl" />
          <div className="flex flex-wrap items-center gap-2">
            <FileTrigger
              acceptedFileTypes={ALLOWED_TYPES}
              onSelect={handlePhotoUpload}
            >
              <Button variant="secondary" size="sm" isDisabled={photoBusy} isPending={isUploadingPhoto}>
                {isUploadingPhoto ? 'Uploading…' : 'Upload photo'}
              </Button>
            </FileTrigger>
            {userData?.photoURL && (
              <Button
                variant="danger-soft"
                size="sm"
                onPress={handleRemovePhoto}
                isDisabled={photoBusy}
                isPending={isRemovingPhoto}
              >
                {isRemovingPhoto ? 'Removing…' : 'Remove photo'}
              </Button>
            )}
            <p className="w-full text-xs text-muted">JPEG, PNG, GIF or WebP, up to 5 MB. This takes effect straight away.</p>
          </div>
        </div>
        {field('displayName', 'Preferred nickname', { isRequired: true, autoComplete: 'nickname' })}
        {field('personalEmail', 'Personal email', { type: 'email', placeholder: 'name@example.com', autoComplete: 'email' })}
      </FormSection>

      <FormSection title="Contact" description="How to reach you, and who to contact in an emergency.">
        <div className="grid grid-cols-[11rem_minmax(0,1fr)] items-start gap-3">
          <CountryCodePicker value={formData.countryCode} onChange={handleCountryCode} />
          {field('phoneNumber', 'Phone number', { type: 'tel', autoComplete: 'tel-national' })}
        </div>
        {field('emergencyContactName', 'Emergency contact name')}
        <div className="grid gap-3 sm:grid-cols-2">
          {field('emergencyContactNumber', 'Emergency contact number', { type: 'tel' })}
          {field('emergencyContactEmail', 'Emergency contact email', { type: 'email', placeholder: 'name@example.com' })}
        </div>
      </FormSection>

      <FormSection title="About you">
        <RadioGroup
          orientation="horizontal"
          value={formData.gender}
          onChange={value => handleInputChange('gender', value)}
        >
          <Label>Gender</Label>
          <div className="flex gap-6">
            {GENDERS.map(option => (
              <Radio key={option} value={option}>
                <Radio.Content>
                  <Radio.Control>
                    <Radio.Indicator />
                  </Radio.Control>
                  {option}
                </Radio.Content>
              </Radio>
            ))}
          </div>
        </RadioGroup>

        <DatePicker
          className="max-w-56"
          value={dobValue}
          maxValue={maxDob}
          isInvalid={!!errors.DOB}
          onChange={date => handleInputChange('DOB', date ? date.toString() : '')}
        >
          <Label>Date of birth</Label>
          <DateField.Group>
            <DateField.Input>
              {segment => <DateField.Segment segment={segment} />}
            </DateField.Input>
            <DateField.Suffix>
              <DatePicker.Trigger>
                <DatePicker.TriggerIndicator />
              </DatePicker.Trigger>
            </DateField.Suffix>
          </DateField.Group>
          <FieldError>{errors.DOB}</FieldError>
          <DatePicker.Popover>
            <Calendar aria-label="Date of birth">
              <Calendar.Header>
                <Calendar.YearPickerTrigger>
                  <Calendar.YearPickerTriggerHeading />
                  <Calendar.YearPickerTriggerIndicator />
                </Calendar.YearPickerTrigger>
                <Calendar.NavButton slot="previous" />
                <Calendar.NavButton slot="next" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>
                  {day => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                </Calendar.GridHeader>
                <Calendar.GridBody>{date => <Calendar.Cell date={date} />}</Calendar.GridBody>
              </Calendar.Grid>
            </Calendar>
          </DatePicker.Popover>
        </DatePicker>

        {addressField('street', 'Street address', 'street-address')}
        <div className="grid gap-3 sm:grid-cols-2">
          {addressField('city', 'City', 'address-level2')}
          {addressField('state', 'State / province', 'address-level1')}
          {addressField('zipCode', 'Zip / postal code', 'postal-code')}
          {addressField('country', 'Country', 'country-name')}
        </div>
      </FormSection>

      <FormSection title="Payment" description="How you would like to be paid.">
        {field('paymentMethod', 'Payment method', { placeholder: 'e.g., Bank Transfer, PayPal' })}
        {field('paymentInfo', 'Payment info', { placeholder: 'Account details or payment address' })}
      </FormSection>

      <FormSection title="Comments">
        <TextField
          fullWidth
          value={formData.userComments}
          onChange={v => handleInputChange('userComments', v)}
        >
          <Label>Anything else we should know</Label>
          <TextArea rows={4} placeholder="Any additional notes or comments" />
        </TextField>
      </FormSection>

      <SaveBar
        dirty={hasChanges}
        saving={isSubmitting}
        onCancel={handleCancel}
        onSave={handleSave}
      />
    </div>
  );
}
