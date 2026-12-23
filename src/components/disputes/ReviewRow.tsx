'use client';

import { Button } from '@heroui/react';
import type { DisputeDocument } from '@/types/firestore';
import { formatMoney, formatSaleDate, formatSaleDateCompact } from './disputeStatus';
import { DisputeScope, Person, SaleDate, StageChip, VerdictBar, type DisputeVerdict } from './disputeUi';

/**
 * A claim on one of the reader's sales: what is claimed, by whom, their argument,
 * and the two verdicts. The dashboard column and the All disputes dialog both
 * draw it, so the same claim never reads two ways.
 *
 * `onOpen` is the column's form: the argument is cut at four lines and the record
 * holds the rest. Without it everything is on the row. Without `onAction` the
 * claim is decided, and its outcome stands where the buttons were.
 */
export function ReviewRow({ dispute, timezone, onOpen, onAction }: {
  dispute: DisputeDocument;
  timezone: string;
  onOpen?: (dispute: DisputeDocument) => void;
  onAction?: (id: string, verdict: DisputeVerdict, reason?: string) => Promise<void>;
}) {
  const what = `the ${formatMoney(dispute.saleAmount)} dispute from ${dispute.createdByName || 'a deleted user'}`;
  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-surface-secondary p-3">
      <div className="flex flex-col gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold tabular-nums">{formatMoney(dispute.saleAmount)}</span>
          <DisputeScope dispute={dispute} />
          {!onAction && <span className="ml-auto"><StageChip dispute={dispute} hint /></span>}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Person name={dispute.createdByName} photoURL={dispute.createdByPhotoURL} />
          <SaleDate iso={dispute.saleDate} timezone={timezone} format={onOpen ? formatSaleDateCompact : formatSaleDate} className="text-muted" />
          {!onOpen && dispute.fanName && <span className="min-w-0 truncate text-muted">Fan <span className="text-foreground">{dispute.fanName}</span></span>}
        </div>
      </div>
      {dispute.Comment && (
        <p className={`max-w-prose whitespace-pre-wrap text-sm [overflow-wrap:anywhere] ${onOpen ? 'line-clamp-4' : ''}`}>{dispute.Comment}</p>
      )}
      {onAction && (
        <VerdictBar
          what={what}
          leading={onOpen && <Button size="sm" variant="ghost" aria-label={`Open ${what}`} onPress={() => onOpen(dispute)}>Open</Button>}
          onAction={(verdict, reason) => onAction(dispute.id, verdict, reason)}
        />
      )}
    </li>
  );
}
