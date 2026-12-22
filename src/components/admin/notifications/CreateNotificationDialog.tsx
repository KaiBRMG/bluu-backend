'use client';

import { useMemo, useState } from 'react';
import {
  Autocomplete,
  Button,
  Checkbox,
  Description,
  EmptyState,
  FieldError,
  Header,
  InputGroup,
  Label,
  ListBox,
  Modal,
  Radio,
  RadioGroup,
  SearchField,
  Select,
  Tag,
  TagGroup,
  TextArea,
  TextField,
  Input,
  toast,
  useFilter,
  type Key,
} from '@heroui/react';
import { ExternalLink, Layers, Plus, SendHorizontal, Users } from 'lucide-react';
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

const RECIPIENT_ICONS = { user: Users, group: Layers, creator: SendHorizontal, allCreators: Layers };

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

  const { contains } = useFilter({ sensitivity: 'base' });

  const sections = useMemo(() => ([
    {
      title: 'Groups',
      options: [
        ...groups.map(group => ({
          id: group.id,
          type: 'group' as const,
          label: group.name,
          detail: `${group.members.length} member${group.members.length !== 1 ? 's' : ''}`,
        })),
        ...(creators.length > 0
          ? [{
              id: ALL_CREATORS_ID,
              type: 'allCreators' as const,
              label: 'All Creators',
              detail: `${creators.length} creator${creators.length !== 1 ? 's' : ''} · Telegram only`,
            }]
          : []),
      ],
    },
    {
      title: 'Users',
      options: users
        .filter(user => !user.isArchived)
        .map(user => ({ id: user.uid, type: 'user' as const, label: user.displayName, detail: user.workEmail })),
    },
    {
      title: 'Creators (Telegram only)',
      options: creators.map(creator => ({ id: creator.uid, type: 'creator' as const, label: creator.stageName })),
    },
  ] as { title: string; options: (Recipient & { detail?: string })[] }[])
    .filter(section => section.options.length > 0), [users, groups, creators]);

  /** Keeps the order they were picked in, which is the order the tags read in. */
  function selectRecipients(keys: string[]) {
    const byKey = new Map(sections.flatMap(s => s.options).map(o => [recipientKey(o), o]));
    setRecipients(prev => {
      const held = prev.filter(r => keys.includes(recipientKey(r)));
      const heldKeys = new Set(held.map(recipientKey));
      return [...held, ...keys.filter(k => !heldKeys.has(k)).flatMap(k => byKey.get(k) ?? [])];
    });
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
                <div className="flex flex-col gap-2">
                  <Autocomplete
                    fullWidth
                    selectionMode="multiple"
                    value={recipients.map(recipientKey)}
                    onChange={(value: Key | Key[] | null) => selectRecipients((value ?? []) as string[])}
                  >
                    <Label>Recipients</Label>
                    <Autocomplete.Trigger>
                      <span className="min-w-0 flex-1 truncate text-left text-sm">
                        {recipients.length === 0 ? 'Select recipients…' : `${recipients.length} selected`}
                      </span>
                      <Autocomplete.Indicator />
                    </Autocomplete.Trigger>
                    <Autocomplete.Popover>
                      <Autocomplete.Filter filter={contains}>
                        <SearchField autoFocus aria-label="Search recipients" name="search" variant="secondary">
                          <SearchField.Group>
                            <SearchField.SearchIcon />
                            <SearchField.Input placeholder="Search users, creators or groups…" />
                            <SearchField.ClearButton />
                          </SearchField.Group>
                        </SearchField>
                        <ListBox
                          className="max-h-72 overflow-y-auto"
                          renderEmptyState={() => <EmptyState>No results found.</EmptyState>}
                        >
                          {sections.map(section => (
                            <ListBox.Section key={section.title}>
                              <Header>{section.title}</Header>
                              {section.options.map(option => (
                                <ListBox.Item
                                  key={recipientKey(option)}
                                  id={recipientKey(option)}
                                  textValue={`${option.label} ${option.detail ?? ''}`}
                                >
                                  <span className="flex min-w-0 flex-col">
                                    <span className="truncate">{option.label}</span>
                                    {option.detail && (
                                      <span className="truncate text-xs text-muted">{option.detail}</span>
                                    )}
                                  </span>
                                  <ListBox.ItemIndicator />
                                </ListBox.Item>
                              ))}
                            </ListBox.Section>
                          ))}
                        </ListBox>
                      </Autocomplete.Filter>
                    </Autocomplete.Popover>
                  </Autocomplete>

                  {recipients.length > 0 && (
                    <TagGroup
                      aria-label="Selected recipients"
                      size="sm"
                      onRemove={keys => selectRecipients(recipients.map(recipientKey).filter(k => !keys.has(k)))}
                    >
                      <TagGroup.List className="flex flex-wrap gap-1.5">
                        {recipients.map(r => {
                          const Icon = RECIPIENT_ICONS[r.type];
                          return (
                            <Tag key={recipientKey(r)} id={recipientKey(r)} textValue={r.label}>
                              <Icon className="size-3" aria-hidden />
                              {r.label}
                              <Tag.RemoveButton />
                            </Tag>
                          );
                        })}
                      </TagGroup.List>
                    </TagGroup>
                  )}
                </div>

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
