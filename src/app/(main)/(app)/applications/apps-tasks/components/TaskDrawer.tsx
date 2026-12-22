'use client';

import { useMemo, useState } from 'react';
import { parseDate } from '@internationalized/date';
import { ListTodo, LogOut, Pencil, Repeat } from 'lucide-react';
import {
  AlertDialog, Button, Calendar, DateField, DatePicker, Description, Drawer, FieldError, Input, Label,
  ListBox, Select, Switch, TextField, ToggleButton, ToggleButtonGroup, toast,
} from '@heroui/react';
import { RICH_TEXT_MARK_CLASSES, RichPromptEditor } from '@/components/rich-text/RichPromptEditor';
import { UserAvatar } from '@/components/people/UserAvatar';
import { promptBodyHtml } from '@/lib/promptHtml';
import { canDeleteTask, canEditTask, formatDue, isClosed, defaultStatus, remapStatus, statusesFor, type TaskActor } from '@/lib/taskAccess';
import { describeRecurrence, parseRecurrence } from '@/lib/taskRecurrence';
import { cn } from '@/lib/utils';
import {
  KIND_LABEL,
  TASK_TEXT_MAX,
  TASK_TITLE_MAX,
  type TaskDocument,
  type TaskKind,
  type TaskPayload,
  type TaskRecurrence,
  type TaskStatus,
} from '@/types/task';
import { EMPTY_RECURRENCE, RecurrenceFields } from './RecurrenceFields';

export interface AssigneeOption {
  uid: string;
  name: string;
  photoURL: string | null;
}

/** `YYYY-MM-DD` ↔ a CalendarDate, with no timezone in between (a due date is a calendar date). */
function toCalendarDate(value: string) {
  try {
    return value ? parseDate(value) : null;
  } catch {
    return null;
  }
}

/** A read-only field: its label above, its value below. */
function ReadField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="flex min-h-8 items-center gap-1.5 text-sm">{children}</dd>
    </div>
  );
}

/**
 * One drawer for creating, editing and reading a task — the Index pattern's
 * record view (REDESIGN.md §4.4).
 *
 *  - **Create** and **edit** show every field the caller may change.
 *  - A task an admin assigned opens **read-only** for its assignee (`canEditTask`
 *    is false): the text is rendered, not editable, and the status select is the
 *    one live control, saving the moment it changes.
 *
 * An existing task always OPENS read-only; **Edit** (offered only where
 * `canEditTask` allows — an admin, or the assignee of a task they made
 * themselves) switches it to the form. Creating opens straight into the form.
 *
 * The body is the shared `RichPromptEditor`. Saving OVERWRITES the task — Tasks
 * has no version history. Escape, the backdrop and Cancel all pass through one
 * discard guard so a half-written task is never dropped silently. Cmd/Ctrl+S
 * saves.
 */
export function TaskDrawer({
  open,
  onOpenChange,
  task,
  actor,
  assigneeOptions,
  defaultAssignee,
  today,
  onCreate,
  onUpdate,
  onDelete,
  onSetStatus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Null = creating. */
  task: TaskDocument | null;
  actor: TaskActor;
  /** Admins only: who a task can be given to. */
  assigneeOptions: AssigneeOption[];
  /** Admins only: pre-selects a new task's assignee (the person they were looking at). */
  defaultAssignee?: string | null;
  /** `YYYY-MM-DD` in the viewer's zone. */
  today: string;
  onCreate: (payload: TaskPayload) => Promise<unknown>;
  onUpdate: (id: string, payload: Partial<TaskPayload>) => Promise<unknown>;
  onDelete: (id: string) => Promise<void>;
  onSetStatus: (id: string, status: TaskStatus) => Promise<void>;
}) {
  const creating = task === null;
  const canEdit = !creating && canEditTask(task, actor);
  const [editing, setEditing] = useState(false);
  const readOnly = !creating && !editing;
  // An admin-assigned task the viewer may work but not rewrite.
  const locked = !creating && !canEdit;
  const canDelete = !creating && canDeleteTask(task, actor);

  const initial = {
    title: task?.title ?? '',
    kind: task?.kind ?? ('once-off' as TaskKind),
    status: task?.status ?? defaultStatus('once-off'),
    dueDate: task?.dueDate ?? '',
    recurrence: task?.recurrence ?? EMPTY_RECURRENCE,
    // An admin's new task starts with nobody: it is always for someone else.
    assigneeUid: task?.assigneeUid ?? (actor.isAdmin ? defaultAssignee ?? '' : actor.uid),
    blocks: task?.blocksClockOut ?? false,
  };
  const [title, setTitle] = useState(initial.title);
  const [kind, setKind] = useState<TaskKind>(initial.kind);
  const [status, setStatus] = useState<TaskStatus>(initial.status);
  const [dueDate, setDueDate] = useState(initial.dueDate);
  const [recurrence, setRecurrence] = useState<TaskRecurrence>(initial.recurrence);
  const [assigneeUid, setAssigneeUid] = useState(initial.assigneeUid);
  const [blocks, setBlocks] = useState(initial.blocks);
  const [html, setHtml] = useState('');
  // The browser normalises whatever the editor is seeded with, so the baseline
  // for "is this dirty" is the FIRST value it echoes back, not what we passed in
  // (see RichPromptEditor).
  const [baseHtml, setBaseHtml] = useState<string | null>(null);
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  // What a confirmed discard does: close the drawer, or just leave edit mode.
  const [confirmDiscard, setConfirmDiscard] = useState<'close' | 'edit' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [assigneeError, setAssigneeError] = useState(false);
  const [recurrenceError, setRecurrenceError] = useState(false);

  const initialHtml = useMemo(() => (task ? promptBodyHtml(task.text, task.textHtml) : ''), [task]);

  const dirty =
    !readOnly &&
    (title !== initial.title ||
      kind !== initial.kind ||
      status !== initial.status ||
      (kind === 'once-off' && dueDate !== initial.dueDate) ||
      (kind === 'role' && JSON.stringify(recurrence) !== JSON.stringify(initial.recurrence)) ||
      assigneeUid !== initial.assigneeUid ||
      blocks !== initial.blocks ||
      (baseHtml !== null && html !== baseHtml));

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmDiscard('close');
    else onOpenChange(false);
  };

  /** Re-seeds every field from the task AS IT IS NOW — a status moved while reading must not be reverted. */
  const startEditing = () => {
    if (!task) return;
    setTitle(task.title);
    setKind(task.kind);
    setStatus(task.status);
    setDueDate(task.dueDate ?? '');
    setRecurrence(task.recurrence ?? EMPTY_RECURRENCE);
    setAssigneeUid(task.assigneeUid);
    setBlocks(task.blocksClockOut);
    setBaseHtml(null);
    setHtml('');
    setTitleError(false);
    setAssigneeError(false);
    setRecurrenceError(false);
    setEditing(true);
  };

  const cancelEdit = () => {
    if (dirty) setConfirmDiscard('edit');
    else setEditing(false);
  };

  const changeKind = (next: TaskKind) => {
    if (next === kind) return;
    setKind(next);
    setStatus(s => remapStatus(s, next));
    if (next === 'role') setDueDate('');
  };

  const save = async () => {
    if (readOnly || saving) return;
    // Every problem is marked at once; focus goes to the first.
    const noTitle = !title.trim();
    const noAssignee = actor.isAdmin && !assigneeUid;
    const noDay = kind === 'role' && !parseRecurrence(recurrence);
    setTitleError(noTitle);
    setAssigneeError(noAssignee);
    setRecurrenceError(noDay);
    if (noTitle || noAssignee || noDay) {
      const first = noTitle ? '#task-title' : noAssignee ? '#task-assignee button' : '#task-days button';
      document.querySelector<HTMLElement>(first)?.focus();
      return;
    }
    setSaving(true);
    try {
      const common = {
        title: title.trim(),
        textHtml: html, // the server sanitises and decides whether it is worth keeping
        kind,
        status,
        dueDate: kind === 'once-off' && dueDate ? dueDate : null,
        recurrence: kind === 'role' ? recurrence : null,
      };
      // Admin-only fields are only ever sent by an admin — the server refuses
      // them from anyone else, so a non-admin must not even include the key.
      const admin = actor.isAdmin ? { assigneeUid, blocksClockOut: blocks } : {};
      if (creating) await onCreate({ ...common, ...admin });
      else await onUpdate(task.id, { ...common, ...admin });
      toast.success(creating ? 'Task created' : 'Task saved');
      onOpenChange(false);
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'Could not save the task');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!task) return;
    setSaving(true);
    try {
      await onDelete(task.id);
      toast.success('Task deleted');
      setConfirmDelete(false);
      onOpenChange(false);
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'Could not delete the task');
    } finally {
      setSaving(false);
    }
  };

  // Reading shows the stored kind; editing shows the form's (it can be flipped).
  const statusOptions = statusesFor(readOnly && task ? task.kind : kind);
  const viewAssignee = assigneeOptions.find(o => o.uid === task?.assigneeUid);
  const dueValue = useMemo(() => toCalendarDate(dueDate), [dueDate]);

  const statusSelect = (
    <Select
      fullWidth
      value={readOnly && task ? task.status : status}
      onChange={v => {
        if (typeof v !== 'string') return;
        // Read-only: the one live control, saved the moment it changes.
        if (readOnly && task) void onSetStatus(task.id, v as TaskStatus);
        else setStatus(v as TaskStatus);
      }}
    >
      <Label>Status</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {statusOptions.map(s => (
            <ListBox.Item key={s} id={s} textValue={s}>
              {s}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );

  const heading = creating ? 'New task' : readOnly ? task.title || 'Untitled' : 'Edit task';

  return (
    <>
      <Drawer>
        <Drawer.Backdrop isOpen={open} onOpenChange={o => (o ? onOpenChange(true) : requestClose())}>
          <Drawer.Content placement="right">
            {/* Wider than the default 24rem: the body editor needs the room. */}
            <Drawer.Dialog aria-label={heading} className="sm:w-[40rem]">
              {/* Cmd/Ctrl+S saves from anywhere in the drawer. `contents`, so the
                  wrapper adds no box between the dialog and its parts. */}
              <div
                className="contents"
                // No drag-to-dismiss: a dismiss refused by the discard guard
                // leaves the drawer where it was dragged.
                onPointerDown={e => e.stopPropagation()}
                onKeyDown={e => {
                  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault();
                    void save();
                  }
                }}
              >
              <Drawer.CloseTrigger />
              <Drawer.Header className="flex flex-col gap-1 pr-10">
                {readOnly ? (
                  <Drawer.Heading className="text-lg leading-snug">{heading}</Drawer.Heading>
                ) : (
                  <>
                    <Drawer.Heading className="sr-only">{heading}</Drawer.Heading>
                    <TextField
                      fullWidth
                      isRequired
                      value={title}
                      onChange={v => { setTitle(v); setTitleError(false); }}
                      isInvalid={titleError}
                      validationBehavior="aria"
                      autoFocus
                      id="task-title"
                    >
                      <Label>Title</Label>
                      <Input maxLength={TASK_TITLE_MAX} placeholder={kind === 'role' ? 'What comes round?' : 'What needs doing?'} />
                      <FieldError>Give it a title.</FieldError>
                    </TextField>
                  </>
                )}
                {readOnly && locked && (
                  <p className="text-sm text-muted">
                    {task.kind === 'role' ? 'A recurring task' : 'A task'} assigned to you by {task.createdByName ?? 'a deleted user'}.
                    {task.dueDate && ` Due ${formatDue(task.dueDate)}.`} You can change its status.
                  </p>
                )}
              </Drawer.Header>

              <Drawer.Body className="flex flex-col gap-5">
                {readOnly && task ? (
                  <dl className="grid gap-4 sm:grid-cols-2">
                    <ReadField label="Kind">
                      {task.kind === 'role' ? <Repeat className="size-3.5 text-muted" aria-hidden /> : <ListTodo className="size-3.5 text-muted" aria-hidden />}
                      {KIND_LABEL[task.kind]}
                    </ReadField>
                    {task.kind === 'role' && (
                      <ReadField label="Repeats">
                        <span className={task.recurrence ? undefined : 'text-warning'}>
                          {task.recurrence ? describeRecurrence(task.recurrence) : 'No day set'}
                        </span>
                      </ReadField>
                    )}
                    {task.dueDate && (
                      <ReadField label="Due date">
                        <span className="tabular-nums">{formatDue(task.dueDate)}</span>
                      </ReadField>
                    )}
                    {actor.isAdmin && (
                      <ReadField label="Assigned to">
                        {viewAssignee ? (
                          <>
                            <UserAvatar name={viewAssignee.name} photoURL={viewAssignee.photoURL} className="size-6 text-[10px]" />
                            {viewAssignee.name}
                          </>
                        ) : (
                          'Former employee'
                        )}
                      </ReadField>
                    )}
                  </dl>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <span id="task-kind-label" className="text-sm font-medium">Kind</span>
                    <ToggleButtonGroup
                      selectionMode="single"
                      disallowEmptySelection
                      selectedKeys={new Set([kind])}
                      onSelectionChange={keys => {
                        const next = Array.from(keys)[0] as TaskKind | undefined;
                        if (next) changeKind(next);
                      }}
                      aria-labelledby="task-kind-label"
                      className="w-fit"
                    >
                      <ToggleButton id="once-off">
                        <ListTodo className="size-3.5" aria-hidden /> Once-off
                      </ToggleButton>
                      <ToggleButton id="role">
                        <Repeat className="size-3.5" aria-hidden /> Recurring
                      </ToggleButton>
                    </ToggleButtonGroup>
                    <p className="text-xs text-muted">
                      {kind === 'role' ? 'Comes round again on the days you choose.' : 'Finished once it is done.'}
                    </p>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  {statusSelect}

                  {kind === 'once-off' && !readOnly && (
                    <DatePicker
                      value={dueValue}
                      onChange={date => setDueDate(date ? date.toString() : '')}
                    >
                      <Label>Due date</Label>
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
                      <Description>Optional.</Description>
                      <DatePicker.Popover>
                        <Calendar aria-label="Due date">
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
                  )}

                  {actor.isAdmin && !readOnly && (
                    <Select
                      id="task-assignee"
                      fullWidth
                      isRequired
                      value={assigneeUid || null}
                      placeholder="Choose a person"
                      isInvalid={assigneeError}
                      validationBehavior="aria"
                      onChange={v => { if (typeof v === 'string') { setAssigneeUid(v); setAssigneeError(false); } }}
                    >
                      <Label>Assigned to</Label>
                      <Select.Trigger>
                        <Select.Value />
                        <Select.Indicator />
                      </Select.Trigger>
                      <FieldError>Choose who it is for.</FieldError>
                      <Select.Popover>
                        <ListBox className="max-h-72 overflow-y-auto">
                          {assigneeOptions.map(o => (
                            <ListBox.Item key={o.uid} id={o.uid} textValue={o.name}>
                              <UserAvatar name={o.name} photoURL={o.photoURL} className="size-6 text-[10px]" />
                              {o.name}
                              <ListBox.ItemIndicator />
                            </ListBox.Item>
                          ))}
                        </ListBox>
                      </Select.Popover>
                    </Select>
                  )}
                </div>

                {kind === 'role' && !readOnly && (
                  <RecurrenceFields value={recurrence} onChange={setRecurrence} today={today} showError={recurrenceError} />
                )}

                {readOnly && task?.blocksClockOut && !isClosed(task) && (
                  <p className="flex items-center gap-1.5 text-sm text-warning">
                    <LogOut className="size-4 shrink-0" aria-hidden />
                    {actor.isAdmin ? 'The assignee is asked about this when they clock out' : 'You will be asked about this when you clock out'}
                    {task.kind === 'role' ? (task.recurrence ? ', on the day it is due.' : ', once it has a day.') : '.'}
                  </p>
                )}

                {actor.isAdmin && !readOnly && (
                  <Switch isSelected={blocks} onChange={setBlocks} className="w-full rounded-xl bg-fill p-3">
                    <Switch.Content className="w-full justify-between">
                      Ask before they clock out
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                    </Switch.Content>
                    <Description className="ps-0 pe-16">
                      {kind === 'role'
                        ? 'On the days it is due, the assignee is shown it when they press Clock Out.'
                        : 'Until this is done, the assignee is shown it when they press Clock Out.'}{' '}
                      They can still clock out anyway.
                    </Description>
                  </Switch>
                )}

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span id="task-body-label" className="text-sm font-medium">Details</span>
                    {!readOnly && <div ref={setToolbarHost} />}
                  </div>
                  {readOnly ? (
                    task.text ? (
                      <div
                        className={cn(
                          'max-h-[40vh] overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-fill p-4 text-sm font-normal leading-relaxed',
                          RICH_TEXT_MARK_CLASSES,
                        )}
                        aria-labelledby="task-body-label"
                        // Re-sanitised on read by promptBodyHtml — the dialect has no
                        // href, style, src or on* to smuggle (lib/promptHtml.ts).
                        dangerouslySetInnerHTML={{ __html: promptBodyHtml(task.text, task.textHtml) }}
                      />
                    ) : (
                      <p className="text-sm text-muted">No details were added.</p>
                    )
                  ) : (
                    <RichPromptEditor
                      id="task-body"
                      ariaLabel="Task details"
                      toolbarLabel="Task formatting"
                      initialHtml={initialHtml}
                      toolbarHost={toolbarHost}
                      placeholder="Add the details — what done looks like, links, who to ask."
                      bodyClassName="min-h-[12rem] max-h-[40vh] font-sans"
                      onChange={h => {
                        setBaseHtml(b => b ?? h);
                        setHtml(h);
                      }}
                    />
                  )}
                  {!readOnly && html.length > TASK_TEXT_MAX && (
                    <p role="alert" className="text-xs text-danger">That is longer than a task can hold.</p>
                  )}
                </div>
              </Drawer.Body>

              <Drawer.Footer className="flex items-center justify-between gap-2">
                <div>
                  {canDelete && (
                    <Button variant="danger-soft" onPress={() => setConfirmDelete(true)} isDisabled={saving}>
                      Delete
                    </Button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="tertiary" onPress={creating || readOnly ? requestClose : cancelEdit} isDisabled={saving}>
                    {readOnly ? 'Close' : 'Cancel'}
                  </Button>
                  {readOnly && canEdit && (
                    <Button variant="primary" onPress={startEditing}>
                      <Pencil className="size-3.5" aria-hidden /> Edit
                    </Button>
                  )}
                  {!readOnly && (
                    <Button variant="primary" onPress={() => void save()} isDisabled={saving || (!creating && !dirty)} isPending={saving}>
                      {saving ? 'Saving…' : creating ? 'Create task' : 'Save'}
                    </Button>
                  )}
                </div>
              </Drawer.Footer>
              </div>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <AlertDialog>
        <AlertDialog.Backdrop isOpen={confirmDiscard !== null} onOpenChange={o => { if (!o) setConfirmDiscard(null); }}>
          <AlertDialog.Container size="sm">
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Icon status="warning" />
                <AlertDialog.Heading>Discard your changes?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>What you have written has not been saved.</AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" onPress={() => setConfirmDiscard(null)}>Keep editing</Button>
                <Button
                  variant="danger"
                  onPress={() => {
                    const then = confirmDiscard;
                    setConfirmDiscard(null);
                    if (then === 'edit') setEditing(false);
                    else onOpenChange(false);
                  }}
                >
                  Discard
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>

      <AlertDialog>
        <AlertDialog.Backdrop isOpen={confirmDelete} onOpenChange={o => { if (!o && !saving) setConfirmDelete(false); }}>
          <AlertDialog.Container size="sm">
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Icon status="danger" />
                <AlertDialog.Heading>Delete this {task?.kind === 'role' ? 'recurring task' : 'task'}?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <span className="font-medium text-foreground">“{task?.title}”</span> will be removed for{' '}
                {task && task.assigneeUid !== actor.uid ? 'its assignee too' : 'good'}. This cannot be undone.
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" onPress={() => setConfirmDelete(false)} isDisabled={saving}>Cancel</Button>
                <Button variant="danger" onPress={() => void remove()} isDisabled={saving} isPending={saving}>
                  {saving ? 'Deleting…' : 'Delete'}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  );
}
