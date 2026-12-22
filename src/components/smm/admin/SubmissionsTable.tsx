'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { InboxIcon } from 'lucide-react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PersonLabel } from '@/components/people/PersonLabel';
import { PlainTable } from '@/components/tables/PlainTable';
import { GroupHeaderRow } from '@/components/smm/shared/GroupHeaderRow';
import { RowMenu } from '@/components/smm/shared/RowMenu';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { ApprovalBadge, NetworkBadge, SubmissionStatusBadge } from '@/components/smm/shared/badges';
import type { SmmSubmission } from '@/types/firestore';

const COLS = 7;

/** Submissions grouped by submitter, with View / Delete row actions. */
export function SubmissionsTable({
  submissions,
  onView,
  onDelete,
}: {
  submissions: SmmSubmission[];
  onView: (submission: SmmSubmission) => void;
  onDelete: (submission: SmmSubmission) => Promise<void>;
}) {
  const [pendingDelete, setPendingDelete] = useState<SmmSubmission | null>(null);
  // Collapsed submitter groups (uids). Groups are expanded by default.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (uid: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(uid)) next.delete(uid); else next.add(uid);
    return next;
  });

  if (submissions.length === 0) {
    return <PageEmptyState icon={InboxIcon} title="No submissions this round" />;
  }

  const byUser = new Map<string, SmmSubmission[]>();
  for (const s of submissions) {
    if (!byUser.has(s.submittedBy)) byUser.set(s.submittedBy, []);
    byUser.get(s.submittedBy)!.push(s);
  }

  return (
    <>
      <PlainTable aria-label="Submissions">
        <thead className="table__header">
          <tr>
            {['Submitted', 'Account', 'Network', 'Post Link', 'Status', 'Approval'].map(h => <th key={h} className="table__column">{h}</th>)}
            <th className="table__column w-12"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="table__body">
          {[...byUser.entries()].flatMap(([uid, subs]) => {
            const open = !collapsed.has(uid);
            return [
              <GroupHeaderRow key={`u-${uid}`} open={open} onToggle={() => toggle(uid)} colSpan={COLS}>
                <PersonLabel name={subs[0].submittedByName ?? ''} photoURL={subs[0].submittedByPhotoURL ?? null} />
                <span className="text-xs text-muted">
                  {subs.length} submission{subs.length === 1 ? '' : 's'}
                </span>
              </GroupHeaderRow>,
              ...(open ? subs.map(s => (
                <tr key={s.id} className="table__row">
                  <td className="table__cell whitespace-nowrap">
                    {s.submissionDate ? format(new Date(s.submissionDate), 'PP') : '—'}
                  </td>
                  <td className="table__cell font-medium">{s.accountName}</td>
                  <td className="table__cell"><NetworkBadge network={s.network} /></td>
                  <td className="table__cell">{s.postLink ? <LinkWithCopy url={s.postLink} className="max-w-40" /> : '—'}</td>
                  <td className="table__cell"><SubmissionStatusBadge status={s.status} /></td>
                  <td className="table__cell"><ApprovalBadge value={s.adminApproval} /></td>
                  <td className="table__cell text-right">
                    <RowMenu
                      label={`Actions for the ${s.accountName} submission`}
                      actions={[{ id: 'view', label: 'View' }, { id: 'delete', label: 'Delete', danger: true }]}
                      onAction={id => (id === 'view' ? onView(s) : setPendingDelete(s))}
                    />
                  </td>
                </tr>
              )) : []),
            ];
          })}
        </tbody>
      </PlainTable>

      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete this submission?"
        body="This permanently removes the submission. If it was approved, its bonus is subtracted from the user’s payout."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const s = pendingDelete;
          setPendingDelete(null);
          await onDelete(s);
        }}
      />
    </>
  );
}
