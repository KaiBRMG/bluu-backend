'use client';

import { useState, type ReactNode } from 'react';
import { Button, Drawer } from '@heroui/react';
import { AttrChip, BasisTag, FanLabel } from '@/components/analytics/analyticsUi';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { NO_DRAG } from '@/lib/drawerDrag';
import { formatSaleDateTime, pluralise } from '@/lib/salary/salaryFormat';
import { saleTypeLabel } from '@/lib/salary/saleTypes';
import { cn } from '@/lib/utils';
import type { DisputeDocument, DisputeSaleSnapshot } from '@/types/firestore';
import { disputeStage, formatMoney, formatSaleDate, skipReasons, STAGE_HINT } from './disputeStatus';
import { DisputeCreatorChip, OVERTURN_COPY, Person, ReasonForm, StageChip, VerdictBar, type DisputeVerdict, type ReasonCopy } from './disputeUi';

const UNTRANSFER_COPY: ReasonCopy = {
  label: 'Why is this transfer being reverted?',
  description: 'Recorded on the sale and the dispute.',
  confirm: 'Revert transfer',
  min: 1,
};

/** "2 sales moved to Jenelle's report, 1 skipped: month finalised". */
function describeTransfer({ transferResult: result, createdByName }: DisputeDocument): string | null {
  if (!result) return null;
  const moved = `${pluralise(result.transferred.length, 'sale')} moved to ${createdByName ? `${createdByName}’s` : 'the filer’s'} report`;
  return result.skipped.length > 0 ? `${moved}, ${result.skipped.length} skipped: ${skipReasons(result.skipped)}` : moved;
}

/**
 * One dispute in full: the dashboard column and CA Admin → Sales open the same
 * record. Whatever the reader may decide sits in the footer, so a long argument
 * never pushes it out of reach.
 *
 * It holds no dispute of its own. It draws the one it is given and reports a
 * verdict upward; the owner keeps the list, the refetch and the toast, so the
 * page behind can never still offer a sale that was ruled on here.
 */
export function DisputeDrawer({ dispute, open, onOpenChange, timezone, onAction, onUntransfer, onOverturn }: {
  /** Kept while the drawer slides shut. */
  dispute: DisputeDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timezone: string;
  /** Set only while the reader may rule on it. */
  onAction?: (id: string, verdict: DisputeVerdict, reason?: string) => Promise<void>;
  /** CA Admin only: put one moved sale back, for a partly wrong approval. */
  onUntransfer?: (saleId: string, reason: string) => Promise<void>;
  /** CA Admin only: reverse the whole approval. */
  onOverturn?: (dispute: DisputeDocument, reason: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <Drawer>
      <Drawer.Backdrop isOpen={open} onOpenChange={next => { if (!busy) onOpenChange(next); }} isKeyboardDismissDisabled={busy}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-xl">
            {dispute && (
              <Record
                key={dispute.id}
                dispute={dispute}
                timezone={timezone}
                onAction={onAction}
                onUntransfer={onUntransfer}
                onOverturn={onOverturn}
                onBusyChange={setBusy}
                onClose={() => onOpenChange(false)}
              />
            )}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

function Record({ dispute, timezone, onAction, onUntransfer, onOverturn, onBusyChange, onClose }: {
  dispute: DisputeDocument;
  timezone: string;
  onAction?: (id: string, verdict: DisputeVerdict, reason?: string) => Promise<void>;
  onUntransfer?: (saleId: string, reason: string) => Promise<void>;
  onOverturn?: (dispute: DisputeDocument, reason: string) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
}) {
  const [overturning, setOverturning] = useState(false);
  const stage = disputeStage(dispute);
  const moved = describeTransfer(dispute);

  return (
    <>
      <Drawer.CloseTrigger />
      <Drawer.Header className="pr-12">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Drawer.Heading className="flex items-center gap-2 tabular-nums">
              <span className="sr-only">Dispute over </span>{formatMoney(dispute.saleAmount)}
            </Drawer.Heading>
            <BasisTag basis="gross" />
            <StageChip dispute={dispute} />
          </div>
          <p className="text-sm text-muted">{STAGE_HINT[stage]}</p>
        </div>
      </Drawer.Header>

      <Drawer.Body className="flex flex-col gap-6">
        <dl className="flex flex-col gap-2 text-sm">
          {dispute.version === 1 && (
            <>
              <Row label="Sale">
                <span className="tabular-nums">{formatSaleDate(dispute.saleDate, timezone)}</span>
                <span className="text-xs text-muted">{timezone}</span>
              </Row>
              <Row label="Fan"><span className="[overflow-wrap:anywhere]">{dispute.fanName || '—'}</span></Row>
              <Row label="Creator"><DisputeCreatorChip dispute={dispute} /></Row>
            </>
          )}
          <Row label="Claimed by"><Person name={dispute.createdByName} photoURL={dispute.createdByPhotoURL} /></Row>
          <Row label="Reviewer"><Person name={dispute.assignedToName} photoURL={dispute.assignedToPhotoURL} none="An admin, because nobody holds the sale" /></Row>
          {/* Absent on everything settled before `resolvedAt` existed: "decided: unknown" would be worse. */}
          {dispute.resolvedAt && (
            <Row label="Decided">
              <span className="tabular-nums">{formatSaleDate(dispute.approvedAt ?? dispute.resolvedAt, timezone)}</span>
              {dispute.approvedVia && (
                <span className="text-muted">approved by {dispute.approvedByName || 'a former agent'}{dispute.approvedVia === 'admin' && ' (admin)'}</span>
              )}
            </Row>
          )}
          {dispute.overturnedAt && (
            <Row label="Overturned">
              <span className="tabular-nums">{formatSaleDate(dispute.overturnedAt, timezone)}</span>
              {dispute.overturnedByName && <span className="text-muted">by {dispute.overturnedByName}</span>}
              {dispute.overturnReason && <p className="w-full text-danger-soft-foreground">{dispute.overturnReason}</p>}
            </Row>
          )}
        </dl>

        {/* The argument is the whole basis of the decision, so it is never cut here. */}
        {dispute.Comment && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">Why it was claimed</h3>
            <p className="max-w-prose whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{dispute.Comment}</p>
          </section>
        )}

        {dispute.version === 2 && dispute.sales.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-sm font-medium">
              {dispute.sales.length === 1 ? 'The sale' : pluralise(dispute.sales.length, 'sale')}
              {dispute.groupSize > 1 && (
                <span className="font-normal text-muted"> · filed with {pluralise(dispute.groupSize - 1, 'other dispute')}</span>
              )}
            </h3>
            {moved && <p className="text-sm text-muted">{moved}</p>}
            <ul className="flex flex-col divide-y divide-separator">
              {dispute.sales.map(sale => (
                <SaleRow key={sale.saleId} sale={sale} dispute={dispute} timezone={timezone} onUntransfer={onUntransfer} onBusyChange={onBusyChange} />
              ))}
            </ul>
          </section>
        )}

        {dispute.version === 1 && stage === 'approved' && (
          <p className="text-sm text-muted">
            Legacy dispute: adjust the sale manually. Disputes filed before the BuddyX integration move nothing when approved.
          </p>
        )}
      </Drawer.Body>

      {onAction && (
        <Drawer.Footer>
          <VerdictBar
            what={`the ${formatMoney(dispute.saleAmount)} dispute`}
            onBusyChange={onBusyChange}
            onAction={async (verdict, reason) => {
              await onAction(dispute.id, verdict, reason);
              onClose();
            }}
          />
        </Drawer.Footer>
      )}
      {onOverturn && stage === 'approved' && (
        <Drawer.Footer>
          {overturning ? (
            <ReasonForm
              copy={OVERTURN_COPY}
              onBusyChange={onBusyChange}
              onCancel={() => setOverturning(false)}
              onConfirm={async reason => {
                await onOverturn(dispute, reason ?? '');
                onClose();
              }}
            />
          ) : (
            <div className="flex w-full items-center justify-between gap-3">
              <p className="text-sm text-muted">Overturning gives every moved sale back.</p>
              <Button size="sm" variant="danger-soft" onPress={() => setOverturning(true)}>Overturn</Button>
            </div>
          )}
        </Drawer.Footer>
      )}
    </>
  );
}

/** One claimed sale, and what the approval did to it. */
function SaleRow({ sale, dispute, timezone, onUntransfer, onBusyChange }: {
  sale: DisputeSaleSnapshot;
  dispute: DisputeDocument;
  timezone: string;
  onUntransfer?: (saleId: string, reason: string) => Promise<void>;
  onBusyChange: (busy: boolean) => void;
}) {
  const [reverting, setReverting] = useState(false);
  const moved = dispute.transferResult?.transferred.includes(sale.saleId) ?? false;
  const skipped = dispute.transferResult?.skipped.find(x => x.saleId === sale.saleId);
  const reverted = dispute.untransfers.some(u => u.saleId === sale.saleId);
  const state = reverted ? 'Reverted' : moved ? 'Moved' : skipped ? `Skipped: ${skipped.reason}` : null;
  const revertable = moved && !reverted && onUntransfer;

  return (
    <li className="flex flex-col gap-1 py-2.5 text-sm">
      <div className="flex items-center gap-2">
        {sale.creatorId && <CreatorChip creatorId={sale.creatorId} name={sale.creatorName || undefined} size="sm" avatarOnly />}
        <FanLabel name={sale.fanName} fanId={sale.fanId} className="min-w-0" />
        <AttrChip className="shrink-0">{saleTypeLabel(sale.type)}</AttrChip>
        <span className="ml-auto shrink-0 font-medium tabular-nums">{formatMoney(sale.gross)}</span>
      </div>
      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-muted', revertable && 'min-h-8')}>
        <span className="tabular-nums">{sale.occurredAt ? formatSaleDateTime(sale.occurredAt, timezone) : '—'}</span>
        {state && <span className={skipped && !reverted ? 'text-warning' : undefined}>{state}</span>}
        {revertable && !reverting && (
          <Button size="sm" variant="danger-soft" className="ml-auto" aria-label={`Un-transfer the ${formatMoney(sale.gross)} sale`} onPress={() => setReverting(true)}>
            Un-transfer
          </Button>
        )}
      </div>
      {revertable && reverting && (
        <ReasonForm
          copy={UNTRANSFER_COPY}
          onBusyChange={onBusyChange}
          onCancel={() => setReverting(false)}
          onConfirm={reason => onUntransfer(sale.saleId, reason ?? '')}
        />
      )}
    </li>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3">
      <dt className="leading-6 text-muted">{label}</dt>
      <dd className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{children}</dd>
    </div>
  );
}
