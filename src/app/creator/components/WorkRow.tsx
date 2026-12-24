'use client';

import { Check, ChevronRight } from 'lucide-react';
import { Button as PlainButton } from 'react-aria-components';
import { Button, Chip } from '@heroui/react';
import { formatAmount } from '@/lib/campaignTracking';
import { cn } from '@/lib/utils';
import { countdownLabel, type AgendaItem } from '../lib/agenda';
import { TAP, URGENCY } from '../theme';
import { SpineNode } from './Spine';

export function WorkRow({ item, todayKey, onOpen, onComplete, sealing, busy, index }: {
  item: AgendaItem;
  todayKey: string;
  /** Opens the detail. The whole row is this target. */
  onOpen: () => void;
  /** Present only where one tap may complete: content planning. Customs complete from the detail. */
  onComplete?: () => void;
  sealing: boolean;
  busy: boolean;
  /** Position within its group, for the arrival stagger. */
  index: number;
}) {
  const urgency = URGENCY[item.urgency];
  const isLate = item.urgency === 'late' && !sealing;

  return (
    <li
      className={cn('flex items-start gap-2 pb-3', sealing ? 'pf-recede' : 'pf-arrive')}
      style={{ animationDelay: sealing ? undefined : `${Math.min(index, 8) * 35}ms` }}
    >
      <span className="shrink-0 pt-3"><SpineNode state={sealing ? 'done' : item.urgency} sealing={sealing} /></span>

      <PlainButton
        onPress={onOpen}
        className="min-w-0 flex-1 cursor-(--cursor-interactive) rounded-2xl px-3 py-2.5 text-left outline-none transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-focus data-[pressed=true]:bg-surface-secondary"
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
          {!!item.amount && item.amount > 0 && <span className="shrink-0 text-sm font-medium tabular-nums">{formatAmount(item.amount)}</span>}
        </span>
        <span className="mt-1 flex items-center gap-1.5">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {item.code && <span className="font-mono text-foreground">{item.code}</span>}
            <span>{item.typeLabel}</span>
            {item.platformLabel && <Chip size="sm" variant="soft">{item.platformLabel}</Chip>}
            {item.contentTypeLabel && <Chip size="sm" variant="soft">{item.contentTypeLabel}</Chip>}
            {/* Says in words what the measure below shows. */}
            <span className={cn('tabular-nums', isLate && cn('font-medium', urgency.text))}>{countdownLabel(item, todayKey)}</span>
            {item.priority === 'High' && <Chip size="sm" variant="soft" className="font-semibold">High priority</Chip>}
          </span>
          {!onComplete && <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden />}
        </span>
        {item.runway !== null && (
          // How much of the time is gone. Scaled, not resized: it sits in a live list.
          <span aria-hidden className="mt-2 block h-[3px] overflow-hidden rounded-full bg-surface-secondary">
            <span className={cn('pf-runway-fill block size-full', sealing ? 'bg-success' : urgency.fill)} style={{ transform: `scaleX(${sealing ? 1 : item.runway})` }} />
          </span>
        )}
      </PlainButton>

      {onComplete && (
        <Button
          isIconOnly variant={sealing ? 'primary' : 'secondary'} className={cn('mt-1 shrink-0', TAP)}
          aria-label={`Mark ${item.title} done`} isDisabled={busy || sealing} onPress={onComplete}
        >
          <Check aria-hidden />
        </Button>
      )}
    </li>
  );
}
