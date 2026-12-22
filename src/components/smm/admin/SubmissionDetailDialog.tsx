'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { Button, Input, Label, Modal, TextArea, TextField, ToggleButton, ToggleButtonGroup, toast } from '@heroui/react';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { ApprovalBadge } from '@/components/smm/shared/badges';
import { SMM_STATUS_LATE, SMM_STATUS_QUALIFIED } from '@/types/firestore';
import type { SmmSubmission, SmmSubmissionStatus } from '@/types/firestore';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5 min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <div className="text-sm break-words">{children}</div>
    </div>
  );
}

/**
 * Admin submission detail. Read-only except numLikes, status, bonusAmount,
 * sysComments, and adminApproval (Approve/Reject). userTotals is synced
 * server-side on the approval transition.
 */
export function SubmissionDetailDialog({
  submission,
  open,
  onOpenChange,
  onSave,
}: {
  submission: SmmSubmission | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (
    submissionId: string,
    updates: Partial<Pick<SmmSubmission, 'numLikes' | 'status' | 'bonusAmount' | 'sysComments' | 'adminApproval'>>,
  ) => Promise<void>;
}) {
  const [numLikes, setNumLikes] = useState('');
  const [bonusAmount, setBonusAmount] = useState('');
  const [status, setStatus] = useState<SmmSubmissionStatus>(SMM_STATUS_QUALIFIED);
  const [sysComments, setSysComments] = useState('');
  const [saving, setSaving] = useState(false);

  // Reseeded whenever the record changes — it stays open after "Save changes"
  // and takes the refreshed submission.
  const [seeded, setSeeded] = useState<{ submission: SmmSubmission | null; open: boolean }>({ submission: null, open: false });
  if (seeded.submission !== submission || seeded.open !== open) {
    setSeeded({ submission, open });
    if (submission && open) {
      setNumLikes(String(submission.numLikes));
      setBonusAmount(String(submission.bonusAmount));
      setStatus(submission.status);
      setSysComments(submission.sysComments);
    }
  }

  if (!submission) return null;

  const save = async (updates: Parameters<typeof onSave>[1], successMsg: string, closeAfter = false) => {
    setSaving(true);
    try {
      await onSave(submission.id, updates);
      toast.success(successMsg);
      if (closeAfter) onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to update submission');
    } finally {
      setSaving(false);
    }
  };

  const saveFields = () =>
    save({
      numLikes: Number(numLikes),
      bonusAmount: Number(bonusAmount),
      status,
      sysComments,
    }, 'Submission updated');

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!saving}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-2xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading className="flex flex-wrap items-center gap-2">
              {submission.accountName}
              <ApprovalBadge value={submission.adminApproval} />
              {submission.isResidual && <span className="text-xs text-muted">(auto-shared)</span>}
            </Modal.Heading>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-4 text-foreground">
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <Field label="Post link">{submission.postLink ? <LinkWithCopy url={submission.postLink} /> : '—'}</Field>
              <Field label="Original link">{submission.originalLink ? <LinkWithCopy url={submission.originalLink} /> : '—'}</Field>
              <Field label="Submitted by">{submission.submittedByName || '—'}</Field>
              <Field label="Screenshot">{submission.screenshotLink ? <LinkWithCopy url={submission.screenshotLink} /> : '—'}</Field>
              <Field label="Post date">{submission.postDate ? format(new Date(submission.postDate), 'PPp') : '—'}</Field>
              <Field label="Submission date">{submission.submissionDate ? format(new Date(submission.submissionDate), 'PPp') : '—'}</Field>
              <Field label="Uploaded from">
                {submission.sourceAccName || <span className="text-muted">Not recorded</span>}
              </Field>
              {/* The network is the SOURCE creator's — it is what pays the network bonus. */}
              <Field label="Source network">{submission.network}</Field>
              <Field label="Tier">Tier {submission.tier}</Field>
            </div>

            <div className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border pt-4 sm:grid-cols-2">
              <TextField fullWidth type="number" variant="secondary" value={numLikes} onChange={setNumLikes}>
                <Label>Likes generated</Label>
                <Input min={0} />
              </TextField>
              <TextField fullWidth type="number" variant="secondary" value={bonusAmount} onChange={setBonusAmount}>
                <Label>Bonus amount ($)</Label>
                <Input min={0} step="0.01" />
              </TextField>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium" id="submission-status">Status</span>
                <ToggleButtonGroup
                  size="sm"
                  aria-labelledby="submission-status"
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={[status]}
                  onSelectionChange={keys => {
                    const [key] = keys;
                    if (key) setStatus(key as SmmSubmissionStatus);
                  }}
                >
                  <ToggleButton id={SMM_STATUS_QUALIFIED}>✅ Qualified</ToggleButton>
                  <ToggleButton id={SMM_STATUS_LATE}><ToggleButtonGroup.Separator />❌ Late</ToggleButton>
                </ToggleButtonGroup>
              </div>
              <TextField fullWidth variant="secondary" className="sm:col-span-2" value={sysComments} onChange={setSysComments}>
                <Label>System comments</Label>
                <TextArea rows={3} />
              </TextField>
            </div>
          </Modal.Body>

          <Modal.Footer className="flex-wrap">
            <div className="mr-auto flex gap-2">
              <Button
                variant="outline"
                isDisabled={saving || submission.adminApproval === 'approved'}
                onPress={() => save({ adminApproval: 'approved' }, 'Submission approved', true)}
              >
                Approve
              </Button>
              <Button
                variant="danger-soft"
                isDisabled={saving || submission.adminApproval === 'rejected'}
                onPress={() => save({ adminApproval: 'rejected' }, 'Submission rejected', true)}
              >
                Reject
              </Button>
            </div>
            <Button onPress={saveFields} isPending={saving}>Save changes</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
