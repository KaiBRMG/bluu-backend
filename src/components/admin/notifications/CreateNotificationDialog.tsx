'use client';

import { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Description,
  FieldError,
  InputGroup,
  Label,
  ListBox,
  Modal,
  Radio,
  RadioGroup,
  Select,
  TextArea,
  TextField,
  Input,
  toast,
} from '@heroui/react';
import { ExternalLink, Plus, Users } from 'lucide-react';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { UserAvatar } from '@/components/people/UserAvatar';
import { TokenPicker, type TokenOption } from '@/components/pickers/TokenPicker';
import { PAGES } from '@/lib/definitions';
import type { BasicUser } from '@/hooks/useBasicUsers';
import type { AdminGroup } from '@/hooks/useAdminUsers';
import type { CreatorRecipient } from '@/hooks/useCreatorRecipients';
import type { NotificationType } from '@/types/firestore';
import { classifyNotificationAction } from '@/lib/notificationActionUrl';
import type { CreateBatchPayload, CreateBatchResult } from '@/hooks/useAdminNotifications';

type ActionUrlMode = 'none' | 'internal' | 'external';

const INTERNAL_PAGES = PAGES.filter(p => p.href !== null);

/** Sentinel id for the "All Creators" pseudo-group — not a real `groups/{id}` doc. */
const ALL_CREATORS_ID = 'all-creators';

interface CreateNotificationDialogProps {
  users: BasicUser[];
  groups: AdminGroup[];
  creators: CreatorRecipient[];
  onCreated: () => void;
  onCreate: (payload: CreateBatchPayload) => Promise<CreateBatchResult>;
}

type RecipientType = 'user' | 'group' | 'creator' | 'allCreators';
interface Recipient {
  id: string;
  type: RecipientType;
  label: string;
}

const NOTIFICATION_TYPES: { value: NotificationType; label: string; dot: string }[] = [
  { value: 'shift', label: 'Shift', dot: 'bg-accent' },
  { value: 'alert', label: 'Alert', dot: 'bg-danger' },
  { value: 'success', label: 'Success', dot: 'bg-success' },
  { value: 'action', label: 'Action', dot: 'bg-warning' },
];

const ACTION_MODES: { value: ActionUrlMode; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'internal', label: 'App page' },
  { value: 'external', label: 'External URL' },
];

const recipientKey = (r: { type: RecipientType; id: string }) => `${r.type}:${r.id}`;

type RecipientChoice = Recipient & Pick<TokenOption, 'section' | 'detail' | 'icon'>;

const GROUP_ICON = (
  <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-default">
    <Users className="size-3.5" />
  </span>
);

export default function CreateNotificationDialog({
  users,
  groups,
  creators,
  onCreated,
  onCreate,
}: CreateNotificationDialogProps) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState<NotificationType>('shift');
  const [actionUrlMode, setActionUrlMode] = useState<ActionUrlMode>('none');
  const [internalPage, setInternalPage] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [sendTelegram, setSendTelegram] = useState(false);

  function resetForm() {
    setRecipients([]);
    setTitle('');
    setMessage('');
    setType('shift');
    setActionUrlMode('none');
    setInternalPage('');
    setExternalUrl('');
    setSendTelegram(false);
  }

  /**
   * The external URL as it will actually be stored, or null while it is not a
   * usable external link. Classified with the same function the server and every
   * click surface use, so `example.com` resolves to `https://example.com` here
   * rather than being mistaken for an app route when the notification is
   * clicked. Anything that does not resolve to an *external* target is rejected
   * — this field is not a way to enter an app path.
   */
  const externalPreview = (() => {
    const target = classifyNotificationAction(externalUrl);
    return target.kind === 'external' ? target.href : null;
  })();
  const externalIsInvalid =
    actionUrlMode === 'external' && externalUrl.trim().length > 0 && externalPreview === null;

  function resolvedActionUrl(): string | null {
    if (actionUrlMode === 'internal') return internalPage || null;
    if (actionUrlMode === 'external') return externalPreview;
    return null;
  }

  const choices = useMemo<RecipientChoice[]>(() => [
    ...groups.map(group => ({
      id: group.id,
      type: 'group' as const,
      label: group.name,
      section: 'Groups',
      detail: `${group.members.length} member${group.members.length !== 1 ? 's' : ''}`,
      icon: GROUP_ICON,
    })),
    ...(creators.length > 0
      ? [{
          id: ALL_CREATORS_ID,
          type: 'allCreators' as const,
          label: 'All Creators',
          section: 'Groups',
          detail: `${creators.length} creator${creators.length !== 1 ? 's' : ''} · Telegram only`,
          icon: GROUP_ICON,
        }]
      : []),
    ...users.filter(user => !user.isArchived).map(user => ({
      id: user.uid,
      type: 'user' as const,
      label: user.displayName,
      section: 'Users',
      detail: user.workEmail,
      icon: <UserAvatar name={user.displayName} photoURL={user.photoURL} className="size-6 shrink-0 text-[10px]" />,
    })),
    ...creators.map(creator => ({
      id: creator.uid,
      type: 'creator' as const,
      label: creator.stageName,
      section: 'Creators (Telegram only)',
      icon: <CreatorAvatar creatorId={creator.uid} name={creator.stageName} className="size-6 text-[10px]" />,
    })),
  ], [users, groups, creators]);
  // An id is only unique within its type, so the picker is keyed on both.
  const options = useMemo(() => choices.map(({ type, ...choice }) => ({ ...choice, id: recipientKey({ type, id: choice.id }) })), [choices]);

  function selectRecipients(keys: string[]) {
    const byKey = new Map(choices.map(choice => [recipientKey(choice), choice]));
    setRecipients(keys.flatMap(k => byKey.get(k) ?? []));
  }

  async function handleSubmit() {
    if (!title.trim() || !message.trim() || recipients.length === 0 || externalIsInvalid) return;

    const userIds = recipients.filter(r => r.type === 'user').map(r => r.id);
    const groupIds = recipients.filter(r => r.type === 'group').map(r => r.id);
    const creatorIds = recipients.filter(r => r.type === 'creator').map(r => r.id);
    const allCreators = recipients.some(r => r.type === 'allCreators');

    setSubmitting(true);
    try {
      const result = await onCreate({
        title: title.trim(),
        message: message.trim(),
        type,
        userIds,
        groupIds,
        creatorIds,
        allCreators,
        actionUrl: resolvedActionUrl(),
        sendTelegram,
      });

      // The in-app notification is committed before Telegram is attempted, so a
      // Telegram problem is a warning on a successful send — not a failure.
      // Creators have no in-app tray (telegram.md), so their share of `result.telegram`
      // is not the same "additive" channel it is for employees — the copy below
      // says "app" only when an employee recipient was actually selected.
      const hasAppRecipients = userIds.length > 0 || groupIds.length > 0;
      const telegram = result.telegram;
      if (telegram && (telegram.skipped || telegram.failed > 0)) {
        toast.warning('Notification sent, but Telegram delivery failed', {
          description: telegram.error,
        });
      } else if (telegram && hasAppRecipients) {
        toast.success('Notification sent via app and Telegram');
      } else if (telegram) {
        toast.success('Notification sent via Telegram');
      } else {
        toast.success('Notification sent successfully');
      }

      resetForm();
      setOpen(false);
      onCreated();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to send notification');
    } finally {
      setSubmitting(false);
    }
  }

  function close() {
    setOpen(false);
    resetForm();
  }

  const canSubmit =
    title.trim().length > 0 &&
    message.trim().length > 0 &&
    recipients.length > 0 &&
    !externalIsInvalid;

  const hasCreatorRecipients = recipients.some(r => r.type === 'creator' || r.type === 'allCreators');

  return (
    <>
      <Button size="sm" variant="primary" onPress={() => setOpen(true)}>
        <Plus className="size-4" />
        Create new notification
      </Button>

      <Modal>
        <Modal.Backdrop isOpen={open} onOpenChange={next => { if (!next && !submitting) close(); }}>
          <Modal.Container size="md" scroll="inside">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>Create Notification</Modal.Heading>
              </Modal.Header>

              <Modal.Body className="flex flex-col gap-4">
                <TokenPicker
                  label="Recipients"
                  showLabel
                  placeholder="Select recipients…"
                  searchPlaceholder="Search users, creators or groups…"
                  emptyText="No results found."
                  options={options}
                  value={recipients.map(recipientKey)}
                  onChange={selectRecipients}
                />

                <TextField fullWidth value={title} onChange={setTitle}>
                  <Label>Title</Label>
                  <Input placeholder="Notification title" />
                </TextField>

                <TextField fullWidth value={message} onChange={setMessage}>
                  <Label>Message</Label>
                  <TextArea placeholder="Notification message" rows={3} />
                </TextField>

                <div className="flex flex-col gap-2">
                  <RadioGroup
                    orientation="horizontal"
                    value={actionUrlMode}
                    onChange={v => setActionUrlMode(v as ActionUrlMode)}
                  >
                    <Label className="w-full">On-click action</Label>
                    {ACTION_MODES.map(mode => (
                      <Radio key={mode.value} value={mode.value}>
                        <Radio.Content>
                          <Radio.Control>
                            <Radio.Indicator />
                          </Radio.Control>
                          {mode.label}
                        </Radio.Content>
                      </Radio>
                    ))}
                  </RadioGroup>

                  {actionUrlMode === 'internal' && (
                    <Select
                      fullWidth
                      aria-label="Page to open"
                      placeholder="Select a page…"
                      value={internalPage || null}
                      onChange={v => { if (typeof v === 'string') setInternalPage(v); }}
                    >
                      <Select.Trigger>
                        <Select.Value />
                        <Select.Indicator />
                      </Select.Trigger>
                      <Select.Popover>
                        <ListBox>
                          {INTERNAL_PAGES.map(page => (
                            <ListBox.Item key={page.pageId} id={page.href!} textValue={page.title}>
                              <span className="flex min-w-0 items-center gap-2">
                                {page.title}
                                <span className="truncate text-xs text-muted">{page.href}</span>
                              </span>
                              <ListBox.ItemIndicator />
                            </ListBox.Item>
                          ))}
                        </ListBox>
                      </Select.Popover>
                    </Select>
                  )}

                  {actionUrlMode === 'external' && (
                    <TextField
                      fullWidth
                      aria-label="External URL"
                      value={externalUrl}
                      onChange={setExternalUrl}
                      isInvalid={externalIsInvalid}
                      validationBehavior="aria"
                    >
                      <InputGroup>
                        <InputGroup.Prefix>
                          <ExternalLink className="size-4 text-muted" aria-hidden />
                        </InputGroup.Prefix>
                        <InputGroup.Input placeholder="https://example.com" />
                      </InputGroup>
                      {externalIsInvalid ? (
                        <FieldError>
                          Not a valid external link. Enter a web address such as example.com/page.
                        </FieldError>
                      ) : (
                        <Description>
                          Opens in the user&rsquo;s browser
                          {externalPreview && externalPreview !== externalUrl.trim() && (
                            <> as <span className="font-mono">{externalPreview}</span></>
                          )}
                          .
                        </Description>
                      )}
                    </TextField>
                  )}
                </div>

                <RadioGroup orientation="horizontal" value={type} onChange={v => setType(v as NotificationType)}>
                  <Label className="w-full">Type</Label>
                  {NOTIFICATION_TYPES.map(t => (
                    <Radio key={t.value} value={t.value}>
                      <Radio.Content>
                        <Radio.Control>
                          <Radio.Indicator />
                        </Radio.Control>
                        <span className={`size-2.5 rounded-full ${t.dot}`} aria-hidden />
                        {t.label}
                      </Radio.Content>
                    </Radio>
                  ))}
                </RadioGroup>

                <div className="flex flex-col gap-2">
                  <Checkbox variant="secondary" isSelected={sendTelegram} onChange={setSendTelegram}>
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                      Also send as a Telegram alert
                    </Checkbox.Content>
                    <Description>
                      The in-app notification is sent either way. Only reaches a recipient who has
                      linked their Telegram account.
                    </Description>
                  </Checkbox>
                  {hasCreatorRecipients && (
                    <p className="text-xs text-muted">
                      Creator recipients have no in-app notification tray, so they always receive
                      this over Telegram — regardless of the checkbox above.
                    </p>
                  )}
                </div>
              </Modal.Body>

              <Modal.Footer>
                <Button variant="tertiary" onPress={close} isDisabled={submitting}>
                  Cancel
                </Button>
                <Button variant="primary" onPress={handleSubmit} isDisabled={!canSubmit} isPending={submitting}>
                  {submitting ? 'Sending…' : 'Send notification'}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
