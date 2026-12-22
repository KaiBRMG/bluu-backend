"use client";

import { useState, useEffect, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  Accordion, Button, Calendar, Chip, DateField, DatePicker, Drawer, Dropdown, FieldError, Input, Label,
  ListBox, Radio, RadioGroup, Select, Switch, Tag, TagGroup, TextArea, TextField, toast, type Key,
} from '@heroui/react';
import { CalendarBody } from '@/components/states/CalendarBody';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import type { AccessChange, AdminFullUser, AdminGroup, UserLifecycleResult } from '@/hooks/useAdminUsers';
import { useAdminData } from '@/hooks/useAdminData';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { validateEmail, validatePhoneNumber, validateRequired } from '@/lib/validation';
import { isAccessBlocked, isAccessExpired, isFreelancer } from '@/lib/userAccess';
import { getPageDef } from '@/lib/definitions';
import { undoToast } from '@/lib/undoToast';
import { cn } from '@/lib/utils';
import { toCalendarDate } from '@/lib/utils/calendarDate';
import { safeTimezone } from '@/lib/utils/timezone';
import { AccessHistory } from './AccessHistory';
import { endDateInfo, personLabel } from './accessFormat';
import { ConvertDialog, EndDateDialog } from './FreelancerDialogs';
import { FreelancerPageList } from './FreelancerFields';
import { GroupSelect } from './GroupSelect';
import { isInvitedUser } from './userStatus';

interface UserDetailContentProps {
  user: AdminFullUser;
  /** Every group in the org — the Groups field needs names, not just ids. */
  groups: AdminGroup[];
  onUpdateUser: (uid: string, updates: Record<string, unknown>) => Promise<UserLifecycleResult>;
  onAddGroupMembers?: (groupId: string, uids: string[]) => Promise<void>;
  onRemoveGroupMember?: (groupId: string, uid: string) => Promise<void>;
  onRefetch?: () => Promise<void>;
  onDeleteUser?: () => Promise<UserLifecycleResult>;
  onChangeAccess: (uid: string, change: AccessChange) => Promise<void>;
  onResendWelcome: (uid: string) => Promise<void>;
  onClose?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface FormData {
  firstName: string;
  lastName: string;
  displayName: string;
  gender: string;
  DOB: string;
  jobTitle: string;
  employmentType: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  countryCode: string;
  phoneNumber: string;
  personalEmail: string;
  emergencyContactName: string;
  emergencyContactNumber: string;
  emergencyContactEmail: string;
  paymentMethod: string;
  paymentInfo: string;
  userComments: string;
  hasPaidLeave: boolean;
}

/** Accordion section each validated field lives in, so a failed save can reveal it. */
const FIELD_SECTION: Partial<Record<keyof FormData, string>> = {
  firstName: 'identity',
  lastName: 'identity',
  displayName: 'identity',
  phoneNumber: 'contact',
  personalEmail: 'contact',
  emergencyContactNumber: 'emergency-contact',
  emergencyContactEmail: 'emergency-contact',
};

const SECTION_LABELS: Record<string, string> = {
  identity: 'Identity',
  work: 'Work',
  'time-tracking': 'Leave',
  address: 'Address',
  contact: 'Contact',
  'emergency-contact': 'Emergency Contact',
  'payment-notes': 'Payment & Notes',
  history: 'Access History',
};

const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contractor', 'Intern'];
const NO_EMPLOYMENT_TYPE = '__none';

/**
 * Normalises a stored DOB to the `YYYY-MM-DD` the date input and Calendar use.
 * Both directions stay in local calendar terms — reading it back as UTC used to
 * shift the date by a day for anyone west of Greenwich.
 */
function toDateInputValue(raw: string | null | undefined): string {
  if (!raw) return '';
  const alreadyPlain = /^\d{4}-\d{2}-\d{2}/.exec(raw);
  if (alreadyPlain) return alreadyPlain[0];
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('en-CA');
}

function buildFormData(user: AdminFullUser): FormData {
  return {
    firstName: user.firstName || '',
    lastName: user.lastName || '',
    displayName: user.displayName || '',
    gender: user.gender || '',
    DOB: toDateInputValue(user.DOB),
    jobTitle: user.jobTitle || '',
    employmentType: user.employmentType || '',
    street: user.address?.street || '',
    city: user.address?.city || '',
    state: user.address?.state || '',
    zipCode: user.address?.zipCode || '',
    country: user.address?.country || '',
    countryCode: user.contactInfo?.countryCode || '+1',
    phoneNumber: user.contactInfo?.phoneNumber || '',
    personalEmail: user.contactInfo?.personalEmail || '',
    emergencyContactName: user.contactInfo?.emergencyContactName || '',
    emergencyContactNumber: user.contactInfo?.emergencyContactNumber || '',
    emergencyContactEmail: user.contactInfo?.emergencyContactEmail || '',
    paymentMethod: user.paymentMethod || '',
    paymentInfo: user.paymentInfo || '',
    userComments: user.userComments || '',
    hasPaidLeave: user.hasPaidLeave ?? false,
  };
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export default function UserDetailContent({
  user,
  groups,
  onUpdateUser,
  onAddGroupMembers,
  onRemoveGroupMember,
  onRefetch,
  onDeleteUser,
  onChangeAccess,
  onResendWelcome,
  onClose,
  onDirtyChange,
}: UserDetailContentProps) {
  const { pagePermissions, updatePermission, loading: permsLoading, error: permsError } = useAdminData();
  // The time-tracking switch writes the whole permission map back, so it must
  // not be pressed before that map has been read.
  const permsReady = !permsLoading && !permsError;
  const { userData: viewer } = useUserData();
  const { timezone: viewerTimezone } = useViewerTimezone();
  // Hides what the server would refuse. The routes check the admin claim.
  const isAdmin = viewer?.groups?.includes('admin') === true;
  const canChangeAccess = isAdmin && viewer?.uid !== user.uid;
  const freelancer = isFreelancer(user);
  const expired = isAccessExpired(user);
  const [accessDialog, setAccessDialog] = useState<'end-date' | 'convert' | null>(null);
  // A page ticked a moment ago, before the server has answered: shown as ticked
  // straight away so several can be ticked in a row without waiting on each.
  const [pageOverrides, setPageOverrides] = useState<Record<string, boolean>>({});
  const [resending, setResending] = useState(false);
  const scope = useId();
  const fid = (name: string) => `${scope}-${name}`;
  const formId = fid('record-form');

  const [formData, setFormData] = useState<FormData>(() => buildFormData(user));
  const [originalData, setOriginalData] = useState<FormData>(() => buildFormData(user));
  const hasChanges = JSON.stringify(formData) !== JSON.stringify(originalData);
  const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
  const [openSections, setOpenSections] = useState<Set<Key>>(() => new Set(['identity']));
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isActive, setIsActive] = useState<boolean>(user.isActive ?? true);
  const [isActiveUpdating, setIsActiveUpdating] = useState(false);
  const [pendingIsActive, setPendingIsActive] = useState<boolean | null>(null);
  const [isTimeTrackingUpdating, setIsTimeTrackingUpdating] = useState(false);
  const [timeTrackingOverride, setTimeTrackingOverride] = useState<boolean | null>(null);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [showEnableConfirm, setShowEnableConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);
  const [groupBusyId, setGroupBusyId] = useState<string | null>(null);

  /**
   * Group membership, edited from the person's own record.
   *
   * It used to live only on the User Groups tab, so moving somebody between
   * groups meant closing this panel, switching tab, finding them in one list,
   * removing them, finding another list and re-typing their name — two
   * mutations across three screens, with the name carried in the operator's
   * head. Group *is* page access, so the most consequential field on an
   * employee record was the one the record did not have.
   *
   * It writes immediately, like the switches beside it, and every outcome
   * toasts with an Undo — the same shape the Sharing page uses for a revoke.
   */
  const handleToggleGroup = async (groupId: string, nextSelected: boolean, silent = false) => {
    const group = groups.find((g) => g.id === groupId);
    if (!group || !onAddGroupMembers || !onRemoveGroupMember) return;
    setGroupBusyId(groupId);
    try {
      if (nextSelected) await onAddGroupMembers(groupId, [user.uid]);
      else await onRemoveGroupMember(groupId, user.uid);
      if (silent) return;
      undoToast(
        nextSelected ? `Added to ${group.name}` : `Removed from ${group.name}`,
        () => void handleToggleGroup(groupId, !nextSelected, true),
        {
          success: true,
          description: nextSelected
            ? 'They can now reach every page this group grants.'
            : 'They can no longer reach the pages this group grants.',
        },
      );
    } catch (err) {
      toast.danger(
        nextSelected ? `Could not add to ${group.name}` : `Could not remove from ${group.name}`,
        { description: errorMessage(err, 'Please try again.') },
      );
    } finally {
      setGroupBusyId(null);
    }
  };

  const timeTrackingPermDoc = pagePermissions.find((p) => p.pageId === 'time-tracking');
  const holdsPage = (pageId: string) => pageOverrides[pageId] ?? (user.permittedPageIds?.includes(pageId) ?? false);
  const enableTimeTracking = freelancer
    ? holdsPage('time-tracking')
    : timeTrackingOverride ?? (user.permittedPageIds?.includes('time-tracking') ?? false);

  const endInfo = endDateInfo(user, viewerTimezone);
  const fullName = personLabel(user);
  const shortName = user.firstName || user.displayName || fullName;
  const canResendWelcome = isInvitedUser(user) && !isAccessBlocked(user);
  const isArchived = !!user.isArchived;

  // Only said when there is a seat to lose — the sentence would be noise on
  // everyone else's dialog. Restoring the person later does not buy it back.
  const gologinSeatNote = user.gologinEmail ? (
    <>
      {' '}
      Their GoLogin seat (<span className="font-mono text-xs">{user.gologinEmail}</span>) will be
      released; restoring them later does not give it back.
    </>
  ) : null;

  // The drawer reads this to guard against closing over edits.
  useEffect(() => {
    onDirtyChange?.(hasChanges);
  }, [hasChanges, onDirtyChange]);

  // Keep the access switch honest if the record changes underneath us (another
  // admin, or a refetch triggered by a save on this same panel).
  const [seenActive, setSeenActive] = useState(user.isActive);
  if (seenActive !== user.isActive) {
    setSeenActive(user.isActive);
    setIsActive(user.isActive ?? true);
  }

  // Focus the first invalid field once its accordion section has actually opened.
  useEffect(() => {
    if (!pendingFocusId) return;
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = document.getElementById(pendingFocusId);
        el?.focus();
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setPendingFocusId(null);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingFocusId]);

  const errorCountFor = (section: string) =>
    (Object.keys(errors) as (keyof FormData)[]).filter((f) => FIELD_SECTION[f] === section).length;

  /**
   * Offboarding frees the person's GoLogin seat server-side. Say what happened
   * to it — and, on failure, say it separately and loudly: the Bluu action
   * succeeded, but a paid seat is still held.
   */
  const reportSeat = (result: UserLifecycleResult) => {
    if (result.gologinSeat === 'failed') {
      toast.warning(`Could not release ${shortName}'s GoLogin seat`, {
        description: 'It is still held and paid for. Remove it on GoLogin → Members.',
      });
    }
    return result.gologinSeat === 'released' ? ' Their GoLogin seat was released.' : '';
  };

  const confirmArchive = async () => {
    setIsActionSubmitting(true);
    try {
      const result = await onUpdateUser(user.uid, { isActive: false, isArchived: true });
      const seat = reportSeat(result);
      toast.success(`${shortName} archived`, {
        description: `They are signed out and moved to Archived Users. No data was deleted.${seat}`,
      });
      setShowArchiveConfirm(false);
      onClose?.();
    } catch (err) {
      toast.danger('Could not archive this user', { description: errorMessage(err, 'Please try again.') });
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const confirmEnable = async () => {
    setIsActionSubmitting(true);
    try {
      await onUpdateUser(user.uid, { isArchived: false, isActive: true });
      toast.success(`${shortName} restored`, {
        description: 'They are back in the Employee Registry and can log in.',
      });
      setShowEnableConfirm(false);
      onClose?.();
    } catch (err) {
      toast.danger('Could not restore this user', { description: errorMessage(err, 'Please try again.') });
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!onDeleteUser || deleteConfirmText.trim() !== fullName) return;
    setIsActionSubmitting(true);
    try {
      const result = await onDeleteUser();
      const seat = reportSeat(result);
      toast.success(`${shortName} permanently deleted`, {
        description: `Their account and all associated data have been removed.${seat}`,
      });
      setShowDeleteConfirm(false);
    } catch (err) {
      toast.danger('Could not delete this user', { description: errorMessage(err, 'Please try again.') });
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const confirmIsActiveChange = async () => {
    if (pendingIsActive === null) return;
    const next = pendingIsActive;
    setIsActiveUpdating(true);
    try {
      const result = await onUpdateUser(user.uid, { isActive: next });
      setIsActive(next);
      const seat = reportSeat(result);
      toast.success(next ? `Access restored for ${shortName}` : `Access revoked for ${shortName}`, {
        description: seat.trim() || undefined,
      });
    } catch (err) {
      toast.danger('Could not change account access', { description: errorMessage(err, 'Please try again.') });
    } finally {
      setIsActiveUpdating(false);
      setPendingIsActive(null);
    }
  };

  const handleTimeTrackingToggle = async (checked: boolean) => {
    setIsTimeTrackingUpdating(true);
    setTimeTrackingOverride(checked);
    try {
      const currentGroups = { ...(timeTrackingPermDoc?.groups || {}) } as Record<string, true>;
      const currentUsers = { ...(timeTrackingPermDoc?.users || {}) } as Record<string, true>;
      if (checked) {
        currentUsers[user.uid] = true;
      } else {
        delete currentUsers[user.uid];
      }
      await updatePermission('time-tracking', { groups: currentGroups, users: currentUsers });
      // updatePermission only refreshes the admin-data cache; permittedPageIds
      // lives on the users list, so without this the switch snaps back.
      await onRefetch?.();
      setTimeTrackingOverride(null);
      toast.success(checked ? 'Time Tracking access granted' : 'Time Tracking access removed');
    } catch (err) {
      setTimeTrackingOverride(null);
      toast.danger('Could not update Time Tracking access', {
        description: errorMessage(err, 'Please try again.'),
      });
    } finally {
      setIsTimeTrackingUpdating(false);
    }
  };

  const handleTogglePage = async (pageId: string, next: boolean) => {
    const title = getPageDef(pageId)?.title ?? pageId;
    setPageOverrides((prev) => ({ ...prev, [pageId]: next }));
    try {
      await onChangeAccess(user.uid, { action: 'set-pages', [next ? 'grant' : 'revoke']: [pageId] });
      toast.success(next ? `${title} added` : `${title} removed`, {
        description:
          next && pageId === 'time-tracking'
            ? 'They’ll set up screen recording and notifications before they can clock in.'
            : undefined,
      });
    } catch (err) {
      toast.danger(`Could not change ${title}`, { description: errorMessage(err, 'Please try again.') });
    } finally {
      // The registry has patched its copy by now (or the call failed), so the
      // record is the truth again either way.
      setPageOverrides((prev) => {
        const rest = { ...prev };
        delete rest[pageId];
        return rest;
      });
    }
  };

  const handleResendWelcome = async () => {
    setResending(true);
    try {
      await onResendWelcome(user.uid);
      toast.success(`Welcome email sent to ${user.workEmail}`);
    } catch (err) {
      toast.danger('Could not send the welcome email', { description: errorMessage(err, 'Please try again.') });
    } finally {
      setResending(false);
    }
  };

  const handleChange = (field: keyof FormData, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleCancel = () => {
    setFormData(originalData);
    setErrors({});
  };

  const handleSave = async () => {
    const newErrors: Partial<Record<keyof FormData, string>> = {};
    const assign = (field: keyof FormData, err: string | null) => {
      if (err) newErrors[field] = err;
    };

    if (freelancer) {
      assign('displayName', validateRequired(formData.displayName, 'Display name'));
    } else {
      assign('firstName', validateRequired(formData.firstName, 'First name'));
      assign('lastName', validateRequired(formData.lastName, 'Last name'));
    }
    assign('personalEmail', validateEmail(formData.personalEmail));
    assign('phoneNumber', validatePhoneNumber(formData.phoneNumber));
    assign('emergencyContactNumber', validatePhoneNumber(formData.emergencyContactNumber));
    assign('emergencyContactEmail', validateEmail(formData.emergencyContactEmail));

    const invalidFields = Object.keys(newErrors) as (keyof FormData)[];
    if (invalidFields.length > 0) {
      setErrors(newErrors);

      // Reveal every section holding an error — otherwise the message renders
      // into a collapsed panel and the save looks like it did nothing.
      const sections = Array.from(
        new Set(invalidFields.map((f) => FIELD_SECTION[f]).filter((s): s is string => !!s))
      );
      setOpenSections((prev) => new Set([...prev, ...sections]));
      setPendingFocusId(fid(invalidFields[0]));

      toast.danger(
        invalidFields.length === 1
          ? 'One field needs fixing before saving'
          : `${invalidFields.length} fields need fixing before saving`,
        { description: sections.map((s) => SECTION_LABELS[s]).join(', ') }
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const profileUpdates: Record<string, unknown> = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        displayName: formData.displayName,
        gender: formData.gender,
        DOB: formData.DOB || null,
        jobTitle: formData.jobTitle,
        employmentType: formData.employmentType,
        address: {
          street: formData.street,
          city: formData.city,
          state: formData.state,
          zipCode: formData.zipCode,
          country: formData.country,
        },
        contactInfo: {
          countryCode: formData.countryCode,
          phoneNumber: formData.phoneNumber,
          personalEmail: formData.personalEmail,
          emergencyContactName: formData.emergencyContactName,
          emergencyContactNumber: formData.emergencyContactNumber,
          emergencyContactEmail: formData.emergencyContactEmail,
        },
        paymentMethod: formData.paymentMethod,
        paymentInfo: formData.paymentInfo,
        userComments: formData.userComments,
        hasPaidLeave: formData.hasPaidLeave,
      };

      await onUpdateUser(user.uid, profileUpdates);

      setOriginalData({ ...formData });
      toast.success('Changes saved');
    } catch (err) {
      toast.danger('Could not save changes', { description: errorMessage(err, 'Please try again.') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedGroups = groups.filter((g) => (user.groups || []).includes(g.id));
  const heldPages = [...new Set([...(user.permittedPageIds ?? []), ...Object.keys(pageOverrides)])].filter(holdsPage);
  const day = (value: string | null | undefined, never: string) =>
    value
      ? new Date(value).toLocaleDateString('en-US', {
          timeZone: user.timezone ? safeTimezone(user.timezone) : undefined,
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : never;

  /** A text field bound to one key of the record. */
  const field = (
    key: Exclude<keyof FormData, 'hasPaidLeave'>,
    label: string,
    opts: { type?: string; placeholder?: string; multiline?: boolean; className?: string } = {},
  ) => (
    <TextField
      id={fid(key)}
      fullWidth
      variant="secondary"
      type={opts.type}
      className={opts.className}
      value={formData[key]}
      onChange={(v) => handleChange(key, v)}
      isInvalid={!!errors[key]}
      validationBehavior="aria"
    >
      <Label>{label}</Label>
      {opts.multiline ? <TextArea rows={4} placeholder={opts.placeholder} /> : <Input placeholder={opts.placeholder} />}
      <FieldError>{errors[key]}</FieldError>
    </TextField>
  );

  const section = (id: string, children: React.ReactNode) => (
    <Accordion.Item key={id} id={id}>
      <Accordion.Heading>
        <Accordion.Trigger>
          <span className="flex flex-1 items-center gap-2">
            {SECTION_LABELS[id]}
            {errorCountFor(id) > 0 && (
              <Chip size="sm" color="danger" variant="soft" className="tabular-nums">
                {errorCountFor(id)}
              </Chip>
            )}
          </span>
          <Accordion.Indicator />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body className="text-foreground">{children}</Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );

  const toggle = (
    label: string,
    hint: string,
    props: { isSelected: boolean; onChange: (next: boolean) => void; isDisabled?: boolean },
  ) => (
    <Switch {...props}>
      <Switch.Content className="w-full justify-between gap-4">
        <span>
          <span className="block text-sm font-medium">{label}</span>
          <span className="block text-xs font-normal text-muted">{hint}</span>
        </span>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
    </Switch>
  );

  const timeTrackingSwitch = toggle(
    'Time Tracking Access',
    permsError
      ? 'Page permissions could not be read, so this cannot be changed now.'
      : freelancer
        ? 'Lets them clock in. They set up screen recording and notifications first.'
        : 'Grants this user the Time Tracking page.',
    {
      isSelected: enableTimeTracking,
      onChange: (checked) =>
        freelancer ? void handleTogglePage('time-tracking', checked) : void handleTimeTrackingToggle(checked),
      isDisabled: isTimeTrackingUpdating || !isAdmin || (!freelancer && !permsReady),
    },
  );

  const accountState = isArchived
    ? { label: 'Archived', hint: 'Removed from the registry and blocked from logging in.' }
    : expired
      ? { label: 'Access Ended', hint: 'Their end date has passed. Set a new one to let them back in.' }
      : isActive
        ? { label: 'Account Active', hint: 'Can sign in and use the system.' }
        : { label: 'Account Disabled', hint: 'Blocked from logging in.' };
  const accountColor = isArchived ? 'default' : expired || !isActive ? 'danger' : 'success';

  const menuItems = [
    ...(canResendWelcome ? [{ id: 'welcome', label: 'Resend Welcome Email' }] : []),
    ...(canChangeAccess
      ? [
          ...(freelancer && !isAccessBlocked(user) ? [{ id: 'convert', label: 'Convert to Employee' }] : []),
          isArchived ? { id: 'restore', label: 'Restore from Archive' } : { id: 'archive', label: 'Archive User' },
          { id: 'delete', label: 'Delete Permanently' },
        ]
      : []),
  ];

  const runMenu = (key: Key) => {
    if (key === 'welcome') void handleResendWelcome();
    else if (key === 'convert') setAccessDialog('convert');
    else if (key === 'restore') {
      if (expired) setAccessDialog('end-date');
      else setShowEnableConfirm(true);
    }
    else if (key === 'archive') setShowArchiveConfirm(true);
    else if (key === 'delete') {
      setDeleteConfirmText('');
      setShowDeleteConfirm(true);
    }
  };

  return (
    <>
      <Drawer.Body className="space-y-6 text-foreground">
        {/* Access & permissions — every control here writes immediately. */}
        <section aria-labelledby={fid('access-heading')} className="space-y-4 rounded-2xl bg-surface-secondary p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id={fid('access-heading')} className="text-sm font-semibold">
              Access &amp; Permissions
            </h3>
            <span className="text-xs text-muted">Applies immediately</span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <Chip color={accountColor} variant="soft">{accountState.label}</Chip>
              <p className="mt-1 text-xs text-muted">{accountState.hint}</p>
            </div>
            {canChangeAccess && (
              <Switch
                aria-label="Account access"
                isSelected={isActive && !expired}
                onChange={(checked) =>
                  // Past the end date there is nothing to switch back on
                  // without choosing a new one.
                  expired ? setAccessDialog('end-date') : setPendingIsActive(checked)
                }
                isDisabled={isActiveUpdating || isArchived}
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            )}
          </div>
          {isArchived && <p className="text-xs text-muted">Restore this user from the archive to change their access.</p>}

          {freelancer ? (
            <>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">End date</p>
                  <p className={cn('mt-0.5 text-xs', endInfo?.tone === 'warn' ? 'text-warning' : 'text-muted')}>
                    {endInfo?.label ?? 'None. Access stays until you revoke it.'}
                  </p>
                </div>
                {canChangeAccess && !isArchived && (
                  <Button variant="tertiary" size="sm" onPress={() => setAccessDialog('end-date')}>
                    Change
                  </Button>
                )}
              </div>
              {timeTrackingSwitch}
              <div>
                <p className="text-sm font-medium">Pages</p>
                <p className="mt-0.5 mb-2 text-xs text-muted">
                  Home, Tasks and Settings are always theirs. Changes apply as you tick.
                </p>
                <FreelancerPageList
                  idPrefix={fid('page')}
                  selected={heldPages}
                  onToggle={(pageId, next) => void handleTogglePage(pageId, next)}
                  disabled={!isAdmin || isArchived}
                />
              </div>
            </>
          ) : (
            <>
              {onAddGroupMembers && onRemoveGroupMember && (
                <div className="space-y-2">
                  <div>
                    <p className="text-sm font-medium">User groups</p>
                    <p className="mt-0.5 text-xs text-muted">Decides which pages they can reach.</p>
                  </div>
                  {selectedGroups.length > 0 ? (
                    <TagGroup
                      aria-label="Groups they are in"
                      size="sm"
                      onRemove={
                        isArchived || groupBusyId !== null
                          ? undefined
                          : (keys) => void handleToggleGroup(String([...keys][0]), false)
                      }
                    >
                      <TagGroup.List>
                        {selectedGroups.map((g) => (
                          <Tag key={g.id} id={g.id} textValue={g.name}>
                            {g.name}
                          </Tag>
                        ))}
                      </TagGroup.List>
                    </TagGroup>
                  ) : (
                    <p className="text-xs text-muted">No groups — they can only reach org-wide pages.</p>
                  )}
                  <GroupSelect
                    label="Add or remove groups"
                    selectionMode="multiple"
                    groups={groups}
                    summary="Change groups"
                    className="w-56"
                    value={selectedGroups.map((g) => g.id)}
                    onChange={(ids) => {
                      if (groupBusyId !== null) return;
                      const added = ids.find((id) => !selectedGroups.some((g) => g.id === id));
                      const removed = selectedGroups.find((g) => !ids.includes(g.id))?.id;
                      if (added) void handleToggleGroup(added, true);
                      else if (removed) void handleToggleGroup(removed, false);
                    }}
                    isDisabled={isArchived}
                  />
                  {isArchived && (
                    <p className="text-xs text-muted">Restore this user from the archive to change their groups.</p>
                  )}
                </div>
              )}
              {timeTrackingSwitch}
            </>
          )}
        </section>

        {/* Employee record — deferred, saved with the footer button. */}
        <form
          id={formId}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
        >
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold">{freelancer ? 'Freelancer Record' : 'Employee Record'}</h3>
            <span className="text-xs text-muted">Saved with the button below</span>
          </div>

          <Accordion allowsMultipleExpanded expandedKeys={openSections} onExpandedChange={setOpenSections}>
            {section(
              'identity',
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  {field('firstName', 'First Name')}
                  {field('lastName', 'Last Name')}
                </div>
                {field('displayName', freelancer ? 'Display Name' : 'Preferred Nickname')}
                <RadioGroup
                  orientation="horizontal"
                  value={formData.gender}
                  onChange={(value) => handleChange('gender', value)}
                >
                  <Label>Gender</Label>
                  <div className="flex gap-6">
                    {['Male', 'Female', 'Other'].map((option) => (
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
                <div className="flex items-end gap-2">
                  <DatePicker
                    className="w-56"
                    value={toCalendarDate(formData.DOB)}
                    onChange={(date) => handleChange('DOB', date ? date.toString() : '')}
                  >
                    <Label>Date of Birth</Label>
                    <DateField.Group variant="secondary">
                      <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
                      <DateField.Suffix>
                        <DatePicker.Trigger>
                          <DatePicker.TriggerIndicator />
                        </DatePicker.Trigger>
                      </DateField.Suffix>
                    </DateField.Group>
                    <DatePicker.Popover>
                      <Calendar aria-label="Date of birth">
                        <CalendarBody />
                      </Calendar>
                    </DatePicker.Popover>
                  </DatePicker>
                  {formData.DOB && (
                    <Button variant="ghost" size="sm" onPress={() => handleChange('DOB', '')}>
                      Clear date
                    </Button>
                  )}
                </div>
              </div>,
            )}

            {section(
              'work',
              <div className="space-y-4">
                {field('jobTitle', 'Job Title', { placeholder: 'e.g., Chat Agent' })}
                <Select
                  variant="secondary"
                  value={formData.employmentType || NO_EMPLOYMENT_TYPE}
                  onChange={(value) => handleChange('employmentType', value === NO_EMPLOYMENT_TYPE ? '' : String(value))}
                >
                  <Label>Employment Type</Label>
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {[NO_EMPLOYMENT_TYPE, ...EMPLOYMENT_TYPES].map((type) => (
                        <ListBox.Item key={type} id={type} textValue={type === NO_EMPLOYMENT_TYPE ? 'Not set' : type}>
                          {type === NO_EMPLOYMENT_TYPE ? 'Not set' : type}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>

                <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-secondary p-3">
                  {[
                    ['Work Email', user.workEmail],
                    [
                      'Time Zone',
                      user.timezone
                        ? `${user.timezone}${user.timezoneOffset ? ` (UTC${user.timezoneOffset})` : ''}`
                        : 'Not set',
                    ],
                    ['Additional Time Zones', user.additionalTimezones?.length ? user.additionalTimezones.join(', ') : 'None'],
                  ].map(([term, value]) => (
                    <div key={term} className="col-span-2">
                      <dt className="text-xs text-muted">{term}</dt>
                      <dd className="mt-0.5 text-sm break-all">{value}</dd>
                    </div>
                  ))}
                  {/* `lastLoginAt` is written only at sign-in and the shell is
                      never quit (rule 9c), so last seen is its own fact —
                      `PresenceReporter`. */}
                  {[
                    ['Created', day(user.createdAt, 'Unknown')],
                    ['Last Sign In', day(user.lastLoginAt, 'Never')],
                    ['Last Seen', day(user.lastActiveAt, 'Not yet recorded')],
                  ].map(([term, value]) => (
                    <div key={term}>
                      <dt className="text-xs text-muted">{term}</dt>
                      <dd className="mt-0.5 text-sm tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>,
            )}

            {/* Keyed 'time-tracking' so validation routing holds. */}
            {!freelancer &&
              section(
                'time-tracking',
                <div className="space-y-4">
                  {!enableTimeTracking && (
                    <p className="text-xs text-muted">Grant Time Tracking access above to configure leave.</p>
                  )}
                  <p className="text-xs text-muted">
                    Idle timeout and screenshot settings are managed in Shift Management → Organization Settings.
                  </p>
                  {toggle('Has Paid Leave', 'Saved with the record.', {
                    isSelected: formData.hasPaidLeave,
                    onChange: (checked) => handleChange('hasPaidLeave', checked),
                    isDisabled: !enableTimeTracking,
                  })}
                  <p className="text-xs text-muted">
                    How many days they get, and one-off adjustments, are set in Shift Management → Settings → Leave.
                  </p>
                </div>,
              )}

            {!freelancer &&
              section(
                'address',
                <div className="space-y-3">
                  {field('street', 'Street Address')}
                  <div className="grid grid-cols-2 gap-3">
                    {field('city', 'City')}
                    {field('state', 'State / Province')}
                    {field('zipCode', 'Zip / Postal Code')}
                    {field('country', 'Country')}
                  </div>
                </div>,
              )}

            {section(
              'contact',
              <div className="space-y-4">
                <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-2">
                  {field('countryCode', 'Country code', { placeholder: '+1' })}
                  {field('phoneNumber', 'Phone number', { type: 'tel' })}
                </div>
                {field('personalEmail', 'Personal Email', { type: 'email' })}
                {/* Read-only: the verified bot connection, written by the
                    Telegram webhook when the user spends their own link. */}
                <div>
                  <p className="mb-1 text-sm font-medium">Telegram</p>
                  <p className="text-sm text-muted">
                    {user.telegram
                      ? `Bot connected${user.telegram.username ? ` as @${user.telegram.username}` : ''}`
                      : 'Bot not connected — no Telegram alerts'}
                  </p>
                </div>
              </div>,
            )}

            {!freelancer &&
              section(
                'emergency-contact',
                <div className="space-y-3">
                  {field('emergencyContactName', 'Name')}
                  {field('emergencyContactNumber', 'Phone Number', { type: 'tel' })}
                  {field('emergencyContactEmail', 'Email', { type: 'email' })}
                </div>,
              )}

            {!freelancer &&
              section(
                'payment-notes',
                <div className="space-y-4">
                  {field('paymentMethod', 'Payment Method', { placeholder: 'e.g., Bank Transfer, PayPal' })}
                  {field('paymentInfo', 'Payment Info', { placeholder: 'Account details or payment address' })}
                  {field('userComments', 'Comments', { placeholder: 'Any additional notes or comments', multiline: true })}
                </div>,
              )}

            {section(
              'history',
              // Read only once opened: a closed panel stays mounted.
              openSections.has('history') && (
                <AccessHistory
                  uid={user.uid}
                  groups={groups}
                  refreshKey={`${user.accessExpiresAt ?? ''}|${(user.permittedPageIds ?? []).length}|${user.isActive}`}
                />
              ),
            )}
          </Accordion>
        </form>
      </Drawer.Body>

      {/* Lifecycle actions kept well clear of the primary action. */}
      <Drawer.Footer className="justify-between">
        {menuItems.length > 0 ? (
          <Dropdown>
            <Button variant="ghost" size="sm">
              Actions
              <ChevronDown className="size-3.5" aria-hidden />
            </Button>
            <Dropdown.Popover placement="top start">
              <Dropdown.Menu aria-label="Account actions" onAction={runMenu} disabledKeys={resending ? ['welcome'] : []}>
                {menuItems.map((item) => (
                  <Dropdown.Item
                    key={item.id}
                    id={item.id}
                    textValue={item.label}
                    variant={item.id === 'delete' ? 'danger' : 'default'}
                  >
                    <Label>{item.label}</Label>
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        ) : (
          <span />
        )}

        <div className="flex gap-3">
          {hasChanges && (
            <Button variant="tertiary" onPress={handleCancel} isDisabled={isSubmitting}>
              Cancel
            </Button>
          )}
          <Button type="submit" form={formId} isDisabled={!hasChanges} isPending={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </Drawer.Footer>

      {accessDialog === 'end-date' && (
        <EndDateDialog user={user} name={shortName} onClose={() => setAccessDialog(null)} onChangeAccess={onChangeAccess} />
      )}
      {accessDialog === 'convert' && (
        <ConvertDialog
          user={user}
          name={shortName}
          groups={groups}
          onClose={() => setAccessDialog(null)}
          onChangeAccess={onChangeAccess}
        />
      )}

      <ConfirmDialog
        open={showArchiveConfirm}
        status="warning"
        confirmVariant="primary"
        title="Archive this user?"
        body={
          <>
            This will deactivate {shortName}&apos;s account and move them to the Archived Users list. They will be
            immediately signed out and blocked from logging in. Their data, such as timesheets and screenshots, is{' '}
            <strong>not</strong> deleted.
            {gologinSeatNote}
          </>
        }
        cancelLabel="Cancel"
        confirmLabel={isActionSubmitting ? 'Archiving...' : 'Archive User'}
        pending={isActionSubmitting}
        onCancel={() => setShowArchiveConfirm(false)}
        onConfirm={() => void confirmArchive()}
      />

      <ConfirmDialog
        open={showEnableConfirm}
        status="accent"
        confirmVariant="primary"
        title="Restore this user from the archive?"
        body={`This will restore ${shortName}'s account, move them back into the Employee Registry, and allow them to log in immediately.`}
        cancelLabel="Cancel"
        confirmLabel={isActionSubmitting ? 'Restoring...' : 'Restore User'}
        pending={isActionSubmitting}
        onCancel={() => setShowEnableConfirm(false)}
        onConfirm={() => void confirmEnable()}
      />

      {/* Irreversible, so it requires typing the name. */}
      <ConfirmDialog
        open={showDeleteConfirm}
        title="Permanently delete this user?"
        body={
          <div className="space-y-3">
            <p>
              This will permanently delete {shortName}&apos;s account and <strong>all of their data</strong> — including
              their timesheets, screenshots, shifts, leave requests, and notifications — remove them from all groups,
              and revoke all page permissions. <strong>This action cannot be undone.</strong>
              {gologinSeatNote}
            </p>
            <TextField variant="secondary" value={deleteConfirmText} onChange={setDeleteConfirmText} autoFocus>
              <Label>Type {fullName} to confirm</Label>
              <Input autoComplete="off" />
            </TextField>
          </div>
        }
        cancelLabel="Cancel"
        confirmLabel={isActionSubmitting ? 'Deleting...' : 'Delete Permanently'}
        pending={isActionSubmitting}
        confirmDisabled={deleteConfirmText.trim() !== fullName}
        onCancel={() => {
          setShowDeleteConfirm(false);
          setDeleteConfirmText('');
        }}
        onConfirm={() => void confirmDelete()}
      />

      <ConfirmDialog
        open={pendingIsActive !== null}
        status={pendingIsActive ? 'accent' : 'danger'}
        confirmVariant={pendingIsActive ? 'primary' : 'danger'}
        title={pendingIsActive ? 'Re-enable account access?' : 'Revoke account access?'}
        body={
          <>
            {pendingIsActive
              ? `This will restore ${shortName}'s access to Bluu Backend. They will be able to log in immediately.`
              : `This will immediately block ${shortName} from logging in. If they are currently logged in, they will be signed out and redirected to an access-revoked screen within seconds. This action can be undone at any time.`}
            {pendingIsActive === false && gologinSeatNote}
          </>
        }
        cancelLabel="Cancel"
        confirmLabel={isActiveUpdating ? 'Updating...' : pendingIsActive ? 'Enable Access' : 'Revoke Access'}
        pending={isActiveUpdating}
        onCancel={() => setPendingIsActive(null)}
        onConfirm={() => void confirmIsActiveChange()}
      />
    </>
  );
}
