'use client';

import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import {
  Button, Description, FieldError, Input, Label, ListBox, Modal, Select, Switch, TextField,
  ToggleButton, ToggleButtonGroup, toast, type Key,
} from '@heroui/react';
import { isPlausibleEmail } from '@/lib/authEmail';
import type { AdminGroup, NewUserPayload } from '@/hooks/useAdminUsers';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import type { AccountType } from '@/lib/userAccess';
import { EndDateField, FreelancerPageList } from './FreelancerFields';

const UNASSIGNED = 'unassigned';

const ACCOUNT_OPTIONS: { value: AccountType; label: string; hint: string }[] = [
  { value: 'employee', label: 'Employee', hint: 'Joins a group and completes full onboarding.' },
  {
    value: 'freelancer',
    label: 'Freelancer',
    hint: 'Temporary access. They only choose a display name, and see just the pages you give them.',
  },
];

interface NewUserDialogProps {
  groups: AdminGroup[];
  onCreate: (payload: NewUserPayload) => Promise<void>;
  disabled?: boolean;
}

/**
 * Registers an employee or a freelancer before their first login — the page's primary action.
 *
 * This dialog is the *only* door into the system: the email entered here is
 * what the login allowlist checks, so a typo means the person is turned away
 * with "your account is not in the system". That is why the email field carries
 * an explicit warning rather than being just another input.
 *
 * The group defaults to the org's default group rather than to "Unassigned".
 * Assigning a group is half of what this action is *for*, and a Select showing
 * "Unassigned — decide later" reads as a filled, deliberate choice rather than
 * as a skipped step — so the old default quietly shipped hires who signed in to
 * an empty sidebar. Unassigned is still available; it just is not the default.
 */
export default function NewUserDialog({ groups, onCreate, disabled = false }: NewUserDialogProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  // Null until chosen, so the org's default shows once the groups arrive.
  const [pickedGroupId, setGroupId] = useState<string | null>(null);
  const [accountType, setAccountType] = useState<AccountType>('employee');
  const [endDay, setEndDay] = useState('');
  const [canClockIn, setCanClockIn] = useState(false);
  const [pageIds, setPageIds] = useState<string[]>([]);
  const { userData: viewer } = useUserData();
  const { timezone } = useViewerTimezone();
  const freelancer = accountType === 'freelancer';
  // Granting pages needs the admin claim; the server checks it.
  const isAdmin = viewer?.groups?.includes('admin') === true;
  const [errors, setErrors] = useState<Record<string, string>>({});

  const assignableGroups = groups.filter((g) => g.id !== UNASSIGNED);
  const defaultGroupId = groups.find((g) => g.isDefault && g.id !== UNASSIGNED)?.id ?? UNASSIGNED;

  const groupId = pickedGroupId ?? defaultGroupId;

  const reset = () => {
    setFirstName('');
    setLastName('');
    setDisplayName('');
    setEmail('');
    setGroupId(null);
    setAccountType('employee');
    setEndDay('');
    setCanClockIn(false);
    setPageIds([]);
    setErrors({});
  };

  const handleOpenChange = (next: boolean) => {
    if (saving) return;
    setOpen(next);
    if (!next) reset();
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!freelancer) {
      if (!firstName.trim()) next.firstName = 'First name is required';
      if (!lastName.trim()) next.lastName = 'Last name is required';
      if (!displayName.trim()) next.displayName = 'Nickname is required';
    }
    if (!email.trim()) next.email = 'Email is required';
    else if (!isPlausibleEmail(email)) next.email = 'Enter a valid email address';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !validate()) return;

    setSaving(true);
    try {
      const address = email.trim();
      if (freelancer) {
        await onCreate({
          accountType: 'freelancer',
          email: address,
          endDay: endDay || null,
          timezone,
          pageIds: canClockIn ? [...pageIds, 'time-tracking'] : pageIds,
        });
        toast.success(`${address} can now sign in`, { description: 'Added as a freelancer. We’ve emailed them how to start.' });
      } else {
        await onCreate({
          accountType: 'employee',
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          displayName: displayName.trim(),
          email: address,
          groupId,
        });
        const group = assignableGroups.find((g) => g.id === groupId);
        toast.success(`${displayName.trim()} can now sign in with ${address}`, {
          description: group
            ? `Added to ${group.name}.`
            : 'No group yet — they can only reach org-wide pages until you assign one.',
        });
      }
      setOpen(false);
      reset();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to register user');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="primary" size="sm" isDisabled={disabled} onPress={() => setOpen(true)}>
        <UserPlus className="size-4" />
        Add person
      </Button>

      <Modal.Backdrop isOpen={open} onOpenChange={handleOpenChange} isDismissable={!saving}>
        <Modal.Container size="lg" scroll="inside">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Add a person</Modal.Heading>
              <p className="text-sm text-muted">They can sign in as soon as this is saved, with the Google account below.</p>
            </Modal.Header>
            <form onSubmit={handleSubmit} noValidate className="contents">
              <Modal.Body className="space-y-4 text-foreground">
                <div className="space-y-1.5">
                  <ToggleButtonGroup
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={[accountType]}
                    onSelectionChange={(keys: Set<Key>) => {
                      setAccountType([...keys][0] as AccountType);
                      setErrors({});
                    }}
                    isDisabled={saving}
                    aria-label="Account type"
                    aria-describedby="accountType-hint"
                    fullWidth
                  >
                    {ACCOUNT_OPTIONS.map((option) => (
                      <ToggleButton key={option.value} id={option.value}>
                        {option.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <p id="accountType-hint" className="text-xs text-muted" aria-live="polite">
                    {ACCOUNT_OPTIONS.find((o) => o.value === accountType)?.hint}
                  </p>
                </div>

                {!freelancer && (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label="First name" value={firstName} onChange={setFirstName} error={errors.firstName} disabled={saving} />
                      <Field label="Last name" value={lastName} onChange={setLastName} error={errors.lastName} disabled={saving} />
                    </div>
                    <Field
                      label="Nickname"
                      hint="What the app calls them, and what their avatar is generated from."
                      value={displayName}
                      onChange={setDisplayName}
                      error={errors.displayName}
                      disabled={saving}
                    />
                  </>
                )}

                <Field
                  label="Login email"
                  hint="Their personal Google account. This exact address is what lets them in — if it's wrong, their login will be blocked."
                  type="email"
                  placeholder="name@gmail.com"
                  value={email}
                  onChange={setEmail}
                  error={errors.email}
                  disabled={saving}
                />

                {!freelancer ? (
                  <Select variant="secondary" value={groupId} onChange={(key) => setGroupId(String(key))} isDisabled={saving}>
                    <Label>User group</Label>
                    <Select.Trigger>
                      <Select.Value />
                      <Select.Indicator />
                    </Select.Trigger>
                    <Description>Decides which pages they can reach. You can change it on their record later.</Description>
                    <Select.Popover>
                      <ListBox>
                        {[...assignableGroups, { id: UNASSIGNED, name: 'Unassigned — decide later' }].map((g) => (
                          <ListBox.Item key={g.id} id={g.id} textValue={g.name}>
                            {g.name}
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        ))}
                      </ListBox>
                    </Select.Popover>
                  </Select>
                ) : (
                  <>
                    <EndDateField id="endDay" value={endDay} onChange={setEndDay} timezone={timezone} disabled={saving} />
                    {isAdmin ? (
                      <>
                        <Switch isSelected={canClockIn} onChange={setCanClockIn} isDisabled={saving}>
                          <Switch.Content className="w-full justify-between gap-4">
                            <span>
                              <span className="block text-sm font-medium">Can clock in</span>
                              <span className="block text-xs text-muted">
                                Turns on time tracking. They set up screen recording and notifications first.
                              </span>
                            </span>
                            <Switch.Control>
                              <Switch.Thumb />
                            </Switch.Control>
                          </Switch.Content>
                        </Switch>
                        <div className="space-y-1.5">
                          <p className="text-sm font-medium">Pages</p>
                          <p className="text-xs text-muted">
                            Home, Tasks and Settings are always theirs. Add others now, or later on their record.
                          </p>
                          <FreelancerPageList
                            idPrefix="new-page"
                            selected={pageIds}
                            onToggle={(pageId, next) =>
                              setPageIds((prev) => (next ? [...prev, pageId] : prev.filter((id) => id !== pageId)))
                            }
                            disabled={saving}
                          />
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-muted">
                        They start with Home, Tasks and Settings. An admin can give them more pages.
                      </p>
                    )}
                  </>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="tertiary" onPress={() => handleOpenChange(false)} isDisabled={saving}>
                  Cancel
                </Button>
                <Button type="submit" isPending={saving}>
                  {saving ? 'Adding…' : freelancer ? 'Add freelancer' : 'Add employee'}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

function Field({
  label,
  hint,
  error,
  value,
  onChange,
  disabled,
  type,
  placeholder,
}: {
  label: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  type?: string;
  placeholder?: string;
}) {
  return (
    <TextField
      fullWidth
      variant="secondary"
      type={type}
      value={value}
      onChange={onChange}
      isDisabled={disabled}
      isInvalid={!!error}
      validationBehavior="aria"
    >
      <Label>{label}</Label>
      <Input autoComplete="off" placeholder={placeholder} />
      {hint && !error && <Description>{hint}</Description>}
      <FieldError>{error}</FieldError>
    </TextField>
  );
}
