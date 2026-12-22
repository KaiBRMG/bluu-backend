"use client";

import { memo, useMemo, useState } from 'react';
import { getLocalTimeZone, parseDate, today } from '@internationalized/date';
import { FileTrigger } from 'react-aria-components';
import {
  Button, Calendar, ComboBox, DateField, DatePicker, Description, FieldError, Input,
  Label, ListBox, Radio, RadioGroup, TextArea, TextField, toast,
} from '@heroui/react';
import type { useUserData } from '@/hooks/useUserData';
import { useAuth } from '@/components/AuthProvider';
import { countryCodes, getFlagEmoji } from '@/lib/countryData';
import {
  ONBOARDING_REQUIRED_ADDRESS, ONBOARDING_REQUIRED_FIELDS, type PersonalInfoFormData,
} from '@/lib/validation';
import { UserAvatar } from '@/components/people/UserAvatar';
import { FormSection } from './FormSection';

/**
 * The personal-details fields, shared by Settings → Personal information and
 * the onboarding details step so the two cannot drift apart. Presentational
 * apart from the photo, which saves on its own: each page keeps its own draft,
 * validation and submit.
 */

export const initialFormState: PersonalInfoFormData = {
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

export type TopField = Exclude<keyof PersonalInfoFormData, 'address'>;
export type AddressField = keyof PersonalInfoFormData['address'];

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
export function toFormData(userData: NonNullable<ReturnType<typeof useUserData>['userData']>): PersonalInfoFormData {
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

export function PersonalInfoSections({
  value: formData,
  errors,
  onField,
  onAddress,
  onCountryCode,
  avatarName,
  photoURL,
  onboarding,
}: {
  value: PersonalInfoFormData;
  errors: Record<string, string>;
  onField: (field: TopField, value: string) => void;
  onAddress: (field: AddressField, value: string) => void;
  /** Must be stable: the country picker is memoised. */
  onCountryCode: (dialCode: string) => void;
  avatarName: string;
  photoURL?: string | null;
  /**
   * Set by the onboarding step: it marks the fields onboarding requires, shows
   * the login email, bounds the birth date and stacks the sections.
   */
  onboarding?: { loginEmail: string };
}) {
  const { user } = useAuth();
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isRemovingPhoto, setIsRemovingPhoto] = useState(false);

  const dobValue = useMemo(() => toCalendarDate(formData.DOB), [formData.DOB]);
  const forOnboarding = !!onboarding;
  const dob = useMemo(() => {
    const now = today(getLocalTimeZone());
    // Onboarding offers only the ages its validation accepts (16 to 100).
    return forOnboarding
      ? {
          min: now.subtract({ years: 100 }),
          max: now.subtract({ years: 16 }),
          start: now.subtract({ years: 25 }),
        }
      : { min: undefined, max: now, start: undefined };
  }, [forOnboarding]);

  const required = (key: TopField) => forOnboarding && ONBOARDING_REQUIRED_FIELDS.some(f => f.key === key);
  const requiredAddress = (key: AddressField) => forOnboarding && ONBOARDING_REQUIRED_ADDRESS.some(f => f.key === key);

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

  const photoBusy = isUploadingPhoto || isRemovingPhoto;

  /** A plain text field bound to one key of the form. */
  const field = (
    key: TopField,
    label: string,
    opts: {
      type?: string;
      placeholder?: string;
      isRequired?: boolean;
      autoComplete?: string;
      maxLength?: number;
    } = {},
  ) => (
    <TextField
      fullWidth
      isRequired={opts.isRequired}
      value={formData[key]}
      onChange={v => onField(key, v)}
      isInvalid={!!errors[key]}
      validationBehavior="aria"
      type={opts.type}
      maxLength={opts.maxLength}
    >
      <Label>{label}</Label>
      <Input placeholder={opts.placeholder} autoComplete={opts.autoComplete} />
      <FieldError>{errors[key]}</FieldError>
    </TextField>
  );

  const addressField = (key: AddressField, label: string, autoComplete: string) => {
    const error = errors[`address${key.charAt(0).toUpperCase()}${key.slice(1)}`];
    return (
      <TextField
        fullWidth
        isRequired={requiredAddress(key)}
        value={formData.address[key]}
        onChange={v => onAddress(key, v)}
        isInvalid={!!error}
        validationBehavior="aria"
      >
        <Label>{label}</Label>
        <Input autoComplete={autoComplete} />
        <FieldError>{error}</FieldError>
      </TextField>
    );
  };

  return (
    <>
      <FormSection stacked={!!onboarding} title="Profile" description="How you appear to colleagues across the app.">
        <div className="flex items-center gap-4">
          <UserAvatar name={avatarName} photoURL={photoURL} className="size-20 text-2xl" />
          <div className="flex flex-wrap items-center gap-2">
            <FileTrigger
              acceptedFileTypes={ALLOWED_TYPES}
              onSelect={handlePhotoUpload}
            >
              <Button variant="secondary" size="sm" isDisabled={photoBusy} isPending={isUploadingPhoto}>
                {isUploadingPhoto ? 'Uploading…' : 'Upload photo'}
              </Button>
            </FileTrigger>
            {photoURL && (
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
        {field('displayName', 'Preferred nickname', { isRequired: true, autoComplete: 'nickname', maxLength: 100 })}
        {onboarding && (
          <TextField fullWidth isReadOnly value={onboarding.loginEmail} type="email">
            <Label>Login email</Label>
            <Input />
            <Description>The account you signed in with. This can&apos;t be changed here.</Description>
          </TextField>
        )}
        {field('personalEmail', onboarding ? 'Alternative email' : 'Personal email', {
          type: 'email',
          placeholder: onboarding ? 'Optional, if different from your login email' : 'name@example.com',
          autoComplete: 'email',
        })}
      </FormSection>

      <FormSection stacked={!!onboarding} title="Contact" description="How to reach you, and who to contact in an emergency.">
        <div className="grid grid-cols-[11rem_minmax(0,1fr)] items-start gap-3">
          <CountryCodePicker value={formData.countryCode} onChange={onCountryCode} />
          {field('phoneNumber', 'Phone number', { type: 'tel', autoComplete: 'tel-national', isRequired: required('phoneNumber') })}
        </div>
        {field('emergencyContactName', 'Emergency contact name', { isRequired: required('emergencyContactName') })}
        <div className="grid gap-3 sm:grid-cols-2">
          {field('emergencyContactNumber', 'Emergency contact number', { type: 'tel' })}
          {field('emergencyContactEmail', 'Emergency contact email', {
            type: 'email',
            placeholder: 'name@example.com',
            isRequired: required('emergencyContactEmail'),
          })}
        </div>
      </FormSection>

      <FormSection stacked={!!onboarding} title="About you">
        <RadioGroup
          orientation="horizontal"
          value={formData.gender}
          onChange={gender => onField('gender', gender)}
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
          minValue={dob.min}
          maxValue={dob.max}
          placeholderValue={dob.start}
          isRequired={required('DOB')}
          validationBehavior="aria"
          isInvalid={!!errors.DOB}
          onChange={date => onField('DOB', date ? date.toString() : '')}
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

      <FormSection stacked={!!onboarding} title="Payment" description="How you would like to be paid.">
        {field('paymentMethod', 'Payment method', { placeholder: 'e.g., Bank Transfer, PayPal', maxLength: 100 })}
        {field('paymentInfo', 'Payment info', { placeholder: 'Account details or payment address', maxLength: 500 })}
      </FormSection>

      <FormSection stacked={!!onboarding} title="Comments">
        <TextField
          fullWidth
          value={formData.userComments}
          onChange={v => onField('userComments', v)}
          maxLength={2000}
        >
          <Label>Anything else we should know</Label>
          <TextArea rows={4} placeholder="Any additional notes or comments" />
        </TextField>
      </FormSection>
    </>
  );
}
