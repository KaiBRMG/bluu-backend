'use client';

import { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@heroui/react';
import { PlainTable } from '@/components/tables/PlainTable';
import { formatSaleDateTime } from '@/lib/salary/salaryFormat';
import type { DisputeDocument } from '@/types/firestore';
import { formatMoney } from './disputeStatus';
import { DisputeScope, Person, SaleDate, StageChip } from './disputeUi';

const COLUMNS = 7;

/**
 * Where the agent's own claims got to. Nothing here needs a decision, so it is a
 * table and not a queue, with the comment on a row of its own when asked for.
 */
export function DisputeLedger({ disputes, timezone }: { disputes: DisputeDocument[]; timezone: string }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <PlainTable aria-label="Your disputes" className="[&_table]:min-w-3xl [&_td]:px-3 [&_th]:px-3">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column">Sale date</th>
          <th scope="col" className="table__column text-right">Amount</th>
          <th scope="col" className="table__column">Fan</th>
          <th scope="col" className="table__column">Creator</th>
          <th scope="col" className="table__column">Reviewer</th>
          <th scope="col" className="table__column">Status</th>
          <th scope="col" className="table__column"><span className="sr-only">Comment</span></th>
        </tr>
      </thead>
      <tbody className="table__body">
        {disputes.map(d => {
          const expanded = expandedId === d.id;
          return (
            <Fragment key={d.id}>
              <tr className="table__row">
                <td className="table__cell"><SaleDate iso={d.saleDate} timezone={timezone} format={formatSaleDateTime} className="text-muted" /></td>
                <td className="table__cell text-right font-medium tabular-nums">{formatMoney(d.saleAmount)}</td>
                <td className="table__cell max-w-40 truncate" title={d.fanName}>{d.fanName || '—'}</td>
                <td className="table__cell max-w-44"><span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><DisputeScope dispute={d} /></span></td>
                <td className="table__cell max-w-44"><Person name={d.assignedToName} photoURL={d.assignedToPhotoURL} none="An admin" /></td>
                <td className="table__cell"><StageChip dispute={d} hint /></td>
                <td className="table__cell text-right">
                  {d.Comment && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-expanded={expanded}
                      aria-controls={expanded ? `comment-${d.id}` : undefined}
                      aria-label={`Your comment on the ${formatMoney(d.saleAmount)} dispute`}
                      onPress={() => setExpandedId(expanded ? null : d.id)}
                    >
                      <ChevronDown className={`size-4 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} aria-hidden />
                    </Button>
                  )}
                </td>
              </tr>
              {expanded && (
                <tr className="table__row" id={`comment-${d.id}`}>
                  <td colSpan={COLUMNS} className="table__cell">
                    <p className="max-w-prose whitespace-pre-wrap text-sm text-muted [overflow-wrap:anywhere]">{d.Comment}</p>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </PlainTable>
  );
}
