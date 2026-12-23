'use client';

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { Button, Card, Chip, Skeleton, toast } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';
import type { AttentionItem, AttentionTarget, AttentionTier, OverviewPerson } from '@/lib/shiftOverview';
import { ToneDot } from './personUi';

/**
 * Dismissals are per admin, per browser: a dismissed line means "I've seen this",
 * not "this is resolved for everyone". Each one expires after two days, which
 * outlives every item in the queue (the oldest look back to yesterday).
 * Storage can throw or come back empty (private window, cleared data) — the
 * queue then simply shows everything, which is the safe failure.
 */
const DISMISS_KEY = 'bluu_shift_attention_dismissed_v1';
const DISMISS_TTL_MS = 2 * 24 * 60 * 60 * 1000;

const DISMISS_EVENT = 'bluu:shift-attention-dismissed';

function readRaw(): string {
  try {
    return window.localStorage.getItem(DISMISS_KEY) ?? '';
  } catch {
    return '';
  }
}

function parseDismissed(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    return Object.fromEntries(Object.entries(parsed).filter(([, exp]) => exp > now));
  } catch {
    return {};
  }
}

function writeDismissed(map: Record<string, number>) {
  try {
    window.localStorage.setItem(DISMISS_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable — the change is lost, the queue shows everything */
  }
  window.dispatchEvent(new Event(DISMISS_EVENT));
}

/** Another window (a second admin tab) or this one writing re-reads the store. */
function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(DISMISS_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(DISMISS_EVENT, onChange);
  };
}

const GROUPS: Array<{ tier: AttentionTier; label: string }> = [
  { tier: 'now', label: 'Right now' },
  { tier: 'earlier', label: 'Records to review' },
];

const TARGET_VERB: Record<AttentionTarget, string> = {
  timeline: 'Open timesheet',
  screenshots: 'See screenshots',
  shifts: 'Open shifts',
};

interface AttentionQueueProps {
  items: AttentionItem[];
  people: Map<string, OverviewPerson>;
  loading: boolean;
  /** One-line all-clear context, e.g. "11 working · 18 scheduled today". */
  clearContext: string;
  onOpen: (uid: string, target: AttentionTarget, date: string) => void;
}

export function AttentionQueue({ items, people, loading, clearContext, onOpen }: AttentionQueueProps) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const dismissed = useMemo(() => parseDismissed(raw), [raw]);
  const [showDismissed, setShowDismissed] = useState(false);

  const dismiss = useCallback((item: AttentionItem, name: string) => {
    writeDismissed({ ...parseDismissed(readRaw()), [item.id]: Date.now() + DISMISS_TTL_MS });
    toast.success(`Hidden: ${name} — ${item.title.toLowerCase()}`, {
      actionProps: {
        children: 'Undo',
        onPress: () => {
          const restored = parseDismissed(readRaw());
          delete restored[item.id];
          writeDismissed(restored);
        },
      },
    });
  }, []);

  const visible = useMemo(
    () => items.filter(i => showDismissed || !dismissed[i.id]),
    [items, dismissed, showDismissed],
  );
  const openCount = items.filter(i => !dismissed[i.id]).length;
  const hiddenCount = items.length - openCount;

  return (
    <Card role="region" aria-labelledby="attention-title">
      <Card.Header className="flex-row items-center gap-3">
        <Card.Title id="attention-title">Needs attention</Card.Title>
        {!loading && openCount > 0 && <Chip size="sm" className="tabular-nums">{openCount}</Chip>}
        {hiddenCount > 0 && (
          <Button size="sm" variant="ghost" className="ml-auto" onPress={() => setShowDismissed(v => !v)}>
            {showDismissed ? 'Hide dismissed' : `Show ${hiddenCount} dismissed`}
          </Button>
        )}
      </Card.Header>
      <Card.Content>
        {loading ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading what needs attention">
            {[0, 1, 2].map(i => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col gap-0.5 text-sm">
            <p>{items.length === 0 ? 'Nothing needs a look.' : 'Nothing new — everything here is dismissed.'}</p>
            {items.length === 0 && <p className="text-xs tabular-nums text-muted">{clearContext}</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {GROUPS.map(({ tier, label }) => {
              const groupItems = visible.filter(i => i.tier === tier);
              return groupItems.length > 0 && (
                <QueueGroup key={tier} label={label} items={groupItems} people={people} dismissed={dismissed} onOpen={onOpen} onDismiss={dismiss} />
              );
            })}
          </div>
        )}
      </Card.Content>
    </Card>
  );
}

function QueueGroup({ label, items, people, dismissed, onOpen, onDismiss }: {
  label: string;
  items: AttentionItem[];
  people: Map<string, OverviewPerson>;
  dismissed: Record<string, number>;
  onOpen: AttentionQueueProps['onOpen'];
  onDismiss: (item: AttentionItem, name: string) => void;
}) {
  return (
    <section>
      <h3 className="mb-1 text-xs font-medium text-muted">
        {label} <span className="tabular-nums">({items.length})</span>
      </h3>
      <ul className="-mx-2">
        {items.map(item => {
          const person = people.get(item.userId);
          const name = person?.displayName ?? 'Unknown user';
          const isDismissed = !!dismissed[item.id];
          return (
            <li key={item.id} className={`flex items-center gap-1 ${isDismissed ? 'opacity-60' : ''}`}>
              {/* The row opens the record; dismissing is its own button beside it. */}
              <Button
                variant="ghost"
                className="h-auto min-w-0 flex-1 justify-start gap-3 rounded-xl px-2 py-2 text-left font-normal"
                onPress={() => onOpen(item.userId, item.target, item.date)}
              >
                <UserAvatar name={name} photoURL={person?.photoURL} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2 text-sm">
                    <ToneDot tone={item.tone} />
                    <span className="truncate"><span className="font-medium">{name}</span> · {item.title}</span>
                  </span>
                  <span className="truncate text-xs tabular-nums text-muted">{item.detail}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                  {TARGET_VERB[item.target]}
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              </Button>
              {!isDismissed && (
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={`Dismiss for me: ${name}, ${item.title}`}
                  onPress={() => onDismiss(item, name)}
                >
                  <X className="size-4" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
