'use client';

import { MailCheck, MailPlus, Undo2, UserRound } from 'lucide-react';
import { Avatar, Button, Chip, Link } from '@heroui/react';
import { PlainTable } from '@/components/tables/PlainTable';
import { SUBMISSION_STATUS_META } from '@/lib/modelSubmissions';
import type { ModelSubmissionSummary } from '@/types/modelSubmission';

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Applications already approved or rejected, with who decided and whether the onboarding email has gone. */
export function DecidedTable({ submissions, onOpen, onUndo, onInvite }: {
  submissions: ModelSubmissionSummary[];
  onOpen: (id: string) => void;
  onUndo: (id: string) => void;
  onInvite: (submission: ModelSubmissionSummary) => void;
}) {
  return (
    <PlainTable aria-label="Decided applications" className="[&_table]:min-w-2xl">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column">Applicant</th>
          <th scope="col" className="table__column">Decision</th>
          <th scope="col" className="table__column">Applied</th>
          <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody className="table__body">
        {submissions.map(s => {
          const { label, color } = SUBMISSION_STATUS_META[s.status];
          const decided = [s.reviewedByName && `by ${s.reviewedByName}`, s.reviewedAt && shortDate(s.reviewedAt)].filter(Boolean).join(', ');
          return (
            <tr key={s.id} className="table__row">
              <th scope="row" className="table__cell text-left font-normal">
                <span className="flex items-center gap-3">
                  <Avatar className="shrink-0">
                    {s.thumbs[0] && <Avatar.Image src={s.thumbs[0].thumbUrl} alt="" className="object-cover" />}
                    <Avatar.Fallback><UserRound className="size-4 text-muted" aria-hidden /></Avatar.Fallback>
                  </Avatar>
                  <span className="min-w-0">
                    <Link onPress={() => onOpen(s.id)} className="font-medium text-foreground">{s.name}</Link>
                    <span className="block text-xs tabular-nums text-muted">
                      {s.age} · {s.city}, {s.country}{s.hasOnlyFans && ' · Has OnlyFans'}
                    </span>
                  </span>
                </span>
              </th>
              <td className="table__cell">
                <Chip size="sm" variant="soft" color={color}>{label}</Chip>
                {decided && <span className="mt-1 block text-xs tabular-nums text-muted">{decided}</span>}
              </td>
              <td className="table__cell whitespace-nowrap text-xs tabular-nums text-muted">{shortDate(s.createdAt)}</td>
              <td className="table__cell">
                <div className="flex items-center justify-end gap-1">
                  {s.status === 'approved' && (s.onboardingInvitedAt ? (
                    <Button size="sm" variant="ghost" aria-label={`Send ${s.name} a new onboarding link`} onPress={() => onInvite(s)}>
                      <MailCheck aria-hidden /> Emailed {shortDate(s.onboardingInvitedAt)}
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" aria-label={`Email ${s.name} their onboarding link`} onPress={() => onInvite(s)}>
                      <MailPlus aria-hidden /> Email link
                    </Button>
                  ))}
                  <Button size="sm" variant="ghost" aria-label={`Move ${s.name} back to the queue`} onPress={() => onUndo(s.id)}>
                    <Undo2 aria-hidden /> Undo
                  </Button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </PlainTable>
  );
}
