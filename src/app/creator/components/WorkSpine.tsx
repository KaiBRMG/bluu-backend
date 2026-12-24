'use client';

import { useState, type ReactNode } from 'react';
import { useCreatorAuth } from '@/components/CreatorAuthProvider';
import type { AgendaItem, DayGroup } from '../lib/agenda';
import type { CreatorWork } from '../lib/useCreatorWork';
import { LoadError } from './LoadError';
import { SpineEnd, SpineGroup, SpineSkeleton } from './Spine';
import { WorkDialog } from './WorkDialog';
import { WorkRow } from './WorkRow';

/** The axis with everything it can be: loading, failed, clear, or full of work, plus the open item. */
export function WorkSpine({ work, groups, failed, errorMessage, empty, endLabel, linked, onLinkedClose }: {
  work: CreatorWork;
  groups: DayGroup[];
  /** A listener this page depends on failed. Checked before `empty`, always. */
  failed: boolean;
  errorMessage: string;
  empty: ReactNode;
  endLabel: string;
  /** An item opened from outside the list, by a link. */
  linked?: AgendaItem | null;
  onLinkedClose?: () => void;
}) {
  const { creatorUser } = useCreatorAuth();
  const { visibleAgenda: { todayKey }, loading, retry, sealing, complete, isBusy } = work;
  const [picked, setPicked] = useState<AgendaItem | null>(null);
  const open = picked ?? linked ?? null;

  let body;
  if (loading) body = <SpineSkeleton rows={4} />;
  else if (failed) body = <LoadError message={errorMessage} onRetry={retry} />;
  else if (groups.length === 0) body = empty;
  else {
    body = (
      <ol>
        {groups.map(group => (
          <SpineGroup key={group.id} label={group.label} sub={group.sub} bucket={group.bucket} count={group.items.length} isToday={group.id === todayKey}>
            {group.items.map((item, i) => (
              <WorkRow
                key={item.key} item={item} index={i} todayKey={todayKey}
                sealing={sealing.has(item.key)} busy={isBusy(item.key)}
                onOpen={() => setPicked(item)}
                // One tap for routine content only. Customs complete from the detail.
                onComplete={item.kind === 'content' ? () => void complete(item) : undefined}
              />
            ))}
          </SpineGroup>
        ))}
        <SpineEnd label={endLabel} />
      </ol>
    );
  }

  return (
    <>
      {body}
      <WorkDialog
        item={open} driveLink={creatorUser?.driveLink} todayKey={todayKey} busy={!!open && isBusy(open.key)}
        onClose={() => { setPicked(null); onLinkedClose?.(); }}
        onComplete={item => void complete(item)}
      />
    </>
  );
}
