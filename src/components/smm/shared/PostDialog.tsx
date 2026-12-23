'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { Button, Dropdown, Input, Label, Modal, TextArea, TextField, toast } from '@heroui/react';
import { PersonLabel } from '@/components/people/PersonLabel';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { useUserName } from '@/hooks/useUserName';
import { useBasicUsers } from '@/hooks/useBasicUsers';
import { DateTimePicker } from '@/components/smm/shared/DateTimePicker';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { accountDisplayName } from '@/components/smm/shared/badges';
import { accountHandle, extractAccountHandle, linkMatchesHandle } from '@/lib/smm/linkUtils';
import { useSmmPostLinkCheck } from '@/hooks/useSmmPostLinkCheck';
import type { SmmAccount, SmmPost } from '@/types/firestore';
import type { SmmPostPayload } from '@/hooks/useSmmPosts';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-baseline gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

/**
 * Post view/edit dialog shared by the week calendar, Show All Posts table and
 * account Content tab. "Actions" reveals Edit / Delete / 💰 Submit for Bonus.
 */
export function PostDialog({
  post,
  accounts,
  open,
  onOpenChange,
  onSave,
  onDelete,
  onSubmitBonus,
  startInEdit = false,
}: {
  post: SmmPost | null;
  accounts: SmmAccount[]; // caller's active accounts, for the Edit account dropdown
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (post: SmmPost, updates: Partial<SmmPostPayload>) => Promise<void>;
  onDelete: (post: SmmPost) => Promise<void>;
  onSubmitBonus?: (post: SmmPost) => void; // absent on the admin page
  startInEdit?: boolean; // open straight into edit mode (row "Edit" actions)
}) {
  const { names } = useUserName();
  const { users } = useBasicUsers();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const [caption, setCaption] = useState('');
  const [accountId, setAccountId] = useState('');
  const [postDate, setPostDate] = useState<Date | undefined>(undefined);
  const [postLink, setPostLink] = useState('');

  // Reset the form whenever a different post is shown or the dialog reopens.
  const [seeded, setSeeded] = useState<{ post: SmmPost | null; open: boolean }>({ post: null, open: false });
  if (seeded.post !== post || seeded.open !== open) {
    setSeeded({ post, open });
    if (post && open) {
      setEditing(startInEdit);
      setCaption(post.caption);
      setAccountId(post.accountId);
      setPostDate(post.postDate ? new Date(post.postDate) : undefined);
      setPostLink(post.postLink);
    }
  }

  const postedByName = post ? names[post.postedBy] ?? '' : '';
  const postedByPhoto = post ? users.find((u) => u.uid === post.postedBy)?.photoURL ?? null : null;

  // Single source of the changed fields — `dirty` and the save body both
  // derive from it.
  const updates: Partial<SmmPostPayload> = {};
  if (post) {
    if (caption !== post.caption) updates.caption = caption;
    if (accountId !== post.accountId) updates.accountId = accountId;
    if (postLink !== post.postLink) updates.postLink = postLink;
    const origIso = post.postDate ? new Date(post.postDate).toISOString() : null;
    if ((postDate?.toISOString() ?? null) !== origIso && postDate) {
      updates.postDate = postDate.toISOString();
    }
  }
  const dirty = Object.keys(updates).length > 0;

  // The link must be a post on the account the post is filed under. Only
  // checked when the link is actually being rewritten — matching the PATCH
  // route, which leaves a pure account move alone.
  const selected = accounts.find((a) => a.id === accountId);
  // The current account can be outside the caller's list (see the dropdown);
  // fall back to the denormalized name, which is the handle by convention.
  const selectedHandle = selected ? accountHandle(selected) : (post?.accountName ?? '');
  const linkHandle = extractAccountHandle(postLink.trim());
  const linkChanged = 'postLink' in updates;
  const linkShapeValid = !!linkHandle;
  const handleMismatch = linkShapeValid && !!selectedHandle
    && !linkMatchesHandle(postLink.trim(), selectedHandle);
  // Same duplicate lookup as the schedule dialog, but the post excludes itself
  // — its own link is already in the schedule by definition.
  const { checking: checkingDuplicate, duplicate } = useSmmPostLinkCheck(postLink, {
    enabled: linkChanged && linkShapeValid && !handleMismatch,
    exclude: post ? { accountId: post.accountId, postId: post.id } : undefined,
  });

  const linkInvalid = linkChanged && (!linkShapeValid || handleMismatch || duplicate);

  if (!post) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(post, updates);
      toast.success('Post updated');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to update post');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setConfirmDelete(false);
    try {
      await onDelete(post);
      toast.success('Post deleted');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to delete post');
    }
  };

  // Keep the current account selectable even if it's no longer in the caller's list.
  const accountOptions = [
    ...(accounts.some(a => a.id === post.accountId) ? [] : [{ value: post.accountId, label: post.accountName }]),
    ...accounts.map(a => ({ value: a.id, label: accountDisplayName(a) })),
  ];

  return (
    <>
      <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!saving}>
        <Modal.Container size="lg" scroll="inside">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{post.accountName}</Modal.Heading>
              {!editing && post.caption && (
                <p className="text-sm whitespace-pre-wrap break-words text-muted">{post.caption}</p>
              )}
            </Modal.Header>

            <Modal.Body>
              {editing ? (
                <div className="flex flex-col gap-3">
                  <OptionSelect label="Account" value={accountId} options={accountOptions} onChange={setAccountId} />
                  <TextField fullWidth variant="secondary" value={caption} onChange={setCaption}>
                    <Label>Caption</Label>
                    <TextArea rows={3} />
                  </TextField>
                  <DateTimePicker label="Post date & time" value={postDate} onChange={setPostDate} />
                  {/* "Copied from" is not editable: it is derived from the
                      viral-copy declaration, which is itself fixed at upload. */}
                  <div className="flex flex-col gap-1.5">
                    <TextField fullWidth variant="secondary" value={postLink} onChange={setPostLink} isInvalid={linkInvalid}>
                      <Label>Post link</Label>
                      <Input placeholder={selectedHandle ? `https://x.com/${selectedHandle}/status/...` : 'https://x.com/...'} />
                    </TextField>
                    {linkChanged && !linkShapeValid && (
                      <p className="text-xs text-danger-soft-foreground">Enter a valid x.com or twitter.com post link.</p>
                    )}
                    {linkChanged && handleMismatch && (
                      <p className="text-xs text-danger-soft-foreground">
                        This link is a post on <span className="font-medium">@{linkHandle}</span>, but the
                        selected account is <span className="font-medium">@{selectedHandle}</span>.
                      </p>
                    )}
                    {duplicate && (
                      <p className="text-xs text-danger-soft-foreground">
                        This post already exists in the database. This form is to record a{' '}
                        <span className="font-semibold">new</span> post upload to one of{' '}
                        <span className="font-semibold">your</span> accounts.
                      </p>
                    )}
                    {checkingDuplicate && (
                      <p className="text-xs text-muted">Checking the schedule for this post…</p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <Field label="Post date">
                    {post.postDate ? format(new Date(post.postDate), 'PPp') : '—'}
                  </Field>
                  {/* The two accounts are deliberately adjacent and both labelled with
                      their direction: "Uploaded to" is the page this post lives on
                      (the post link), "Copied from" is the page the content came
                      from (the original link). */}
                  <Field label="Uploaded to">
                    <span className="block space-y-0.5">
                      <span className="block font-medium">{post.accountName}</span>
                      {post.postLink
                        ? <LinkWithCopy url={post.postLink} />
                        : <span className="block text-xs text-muted">No post link recorded.</span>}
                    </span>
                  </Field>
                  <Field label="Copied from">
                    {post.sourceAccName ? (
                      <span className="block space-y-0.5">
                        <span className="block font-medium">{post.sourceAccName}</span>
                        {post.originalLink && <LinkWithCopy url={post.originalLink} />}
                        <span className="block text-xs text-muted">Bonus is halved for copied posts.</span>
                      </span>
                    ) : (
                      <span className="text-muted">Not a copy — no network bonus</span>
                    )}
                  </Field>
                  <Field label="Posted by">
                    <PersonLabel name={postedByName} photoURL={postedByPhoto} />
                  </Field>
                </div>
              )}
            </Modal.Body>

            <Modal.Footer>
              {editing ? (
                <>
                  <Button variant="tertiary" onPress={() => setEditing(false)} isDisabled={saving}>Cancel</Button>
                  <Button onPress={handleSave} isPending={saving} isDisabled={!dirty || linkInvalid || checkingDuplicate}>Save</Button>
                </>
              ) : (
                <Dropdown>
                  <Button variant="outline">Actions</Button>
                  <Dropdown.Popover placement="top end">
                    <Dropdown.Menu
                      onAction={key => {
                        if (key === 'edit') setEditing(true);
                        else if (key === 'delete') setConfirmDelete(true);
                        else {
                          onOpenChange(false);
                          onSubmitBonus?.(post);
                        }
                      }}
                    >
                      <Dropdown.Item id="edit" textValue="Edit"><Label>Edit</Label></Dropdown.Item>
                      <Dropdown.Item id="delete" textValue="Delete" variant="danger"><Label>Delete</Label></Dropdown.Item>
                      {onSubmitBonus && (
                        <Dropdown.Item id="bonus" textValue="Submit for Bonus"><Label>💰 Submit for Bonus</Label></Dropdown.Item>
                      )}
                    </Dropdown.Menu>
                  </Dropdown.Popover>
                </Dropdown>
              )}
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this post?"
        body="This removes the post from the content schedule permanently."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
      />
    </>
  );
}
