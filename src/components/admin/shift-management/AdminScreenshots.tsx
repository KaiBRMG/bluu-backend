'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Trash2 } from 'lucide-react';
import { Button, Checkbox, Meter, Skeleton, toast } from '@heroui/react';
// A thumbnail is a picture that opens, not a HeroUI button.
import { Button as RowButton } from 'react-aria-components';
import { useAuth } from '@/components/AuthProvider';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { DayPicker } from '@/components/timesheet/DayPicker';
import { ScreenshotViewer } from '@/components/timesheet/ScreenshotViewer';
import { useAdminScreenshots } from '@/hooks/useAdminScreenshots';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { formatClock } from '@/lib/shiftOverview';
import { addCalendarDays } from '@/lib/utils/timezone';

const GRID = 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4';

/** One person's screenshots for a day: open, select and delete. Bulk deletion lives in Settings. */
export default function AdminScreenshots({ selectedUserId, initialDate }: {
  selectedUserId: string;
  /** Day to open on (YYYY-MM-DD). */
  initialDate?: string;
}) {
  const { user } = useAuth();
  const { timezone } = useViewerTimezone();
  const today = new Date().toLocaleDateString('en-CA');

  const [date, setDate] = useState(initialDate && initialDate < today ? initialDate : today);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  /** The screen on view: [capture group, screen within it]. */
  const [openAt, setOpenAt] = useState<[number, number] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { groups, loading, error, refetch } = useAdminScreenshots(selectedUserId, date, timezone);

  const formatTime = (iso: string) => formatClock(new Date(iso).getTime(), timezone);

  const changeDate = (next: string) => {
    setDate(next);
    setSelected(new Set());
  };

  const toggle = (id: string, on: boolean) => setSelected(prev => {
    const next = new Set(prev);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });

  const screenshotIds = groups.filter(g => selected.has(g.captureGroup)).flatMap(g => g.screens.map(s => s.id));

  const remove = async () => {
    if (!user || screenshotIds.length === 0) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/time-tracking/screenshots/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ screenshotIds }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed: ${res.status}`);
      }
      toast.success(`${screenshotIds.length} screenshot${screenshotIds.length === 1 ? '' : 's'} deleted`);
      setSelected(new Set());
      await refetch();
    } catch (err) {
      toast.danger('Could not delete the screenshots', { description: err instanceof Error ? err.message : 'Please try again.' });
    } finally {
      setConfirming(false);
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button isIconOnly variant="ghost" aria-label="Previous day" onPress={() => changeDate(addCalendarDays(date, -1))}>
          <ChevronLeft className="size-4" />
        </Button>
        <DayPicker label="Screenshots for" value={date} max={today} onChange={changeDate} />
        <Button isIconOnly variant="ghost" aria-label="Next day" isDisabled={date >= today} onPress={() => changeDate(addCalendarDays(date, 1))}>
          <ChevronRight className="size-4" />
        </Button>
        {groups.length > 0 && !loading && !error && (
          <Checkbox
            className="ml-2"
            isSelected={selected.size === groups.length}
            isIndeterminate={selected.size > 0 && selected.size < groups.length}
            onChange={on => setSelected(new Set(on ? groups.map(g => g.captureGroup) : []))}
          >
            <Checkbox.Content>
              <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
              Select all ({groups.length})
            </Checkbox.Content>
          </Checkbox>
        )}
        {selected.size > 0 && (
          <Button variant="danger-soft" className="ml-auto" onPress={() => setConfirming(true)}>
            <Trash2 className="size-4" /> Delete {selected.size} selected
          </Button>
        )}
      </div>

      {error ? (
        // An error is not "no screenshots".
        <LoadError message={error} onRetry={refetch} />
      ) : loading ? (
        <div className={GRID} aria-busy="true" aria-label="Loading screenshots">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-video w-full rounded-lg" />)}
        </div>
      ) : groups.length === 0 ? (
        <PageEmptyState icon={ImageOff} title="No screenshots" description="None were captured on this day." />
      ) : (
        <ul className={GRID}>
          {groups.map((group, groupIndex) => {
            const first = group.screens[0];
            if (!first) return null;
            const time = formatTime(group.timestampUTC);
            const count = `${group.screenCount} screen${group.screenCount === 1 ? '' : 's'}`;
            return (
              <li key={group.captureGroup} className="relative flex flex-col gap-1.5">
                <RowButton
                  onPress={() => setOpenAt([groupIndex, 0])}
                  aria-label={`Open screenshot from ${time}, ${count}`}
                  className="block w-full cursor-pointer rounded-lg outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus"
                >
                  {/* Signed Storage URLs; next/image would proxy the bytes through Vercel (rule 9i). */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={first.thumbnailUrl || first.url}
                    alt=""
                    loading="lazy"
                    className="aspect-video w-full rounded-lg border border-separator object-cover transition-opacity hover:opacity-80"
                  />
                </RowButton>
                <Checkbox
                  aria-label={`Select screenshot from ${time}`}
                  className="absolute top-1.5 left-1.5 rounded-lg bg-surface p-1.5"
                  isSelected={selected.has(group.captureGroup)}
                  onChange={on => toggle(group.captureGroup, on)}
                >
                  <Checkbox.Content>
                    <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                  </Checkbox.Content>
                </Checkbox>
                <p className="text-center text-xs tabular-nums text-muted">{time} · {count}</p>
                {/* No reading is unknown, never 0% and never 100%. */}
                {group.activityPercent === null ? (
                  <p className="text-center text-xs text-muted">No activity reading</p>
                ) : (
                  <Meter
                    aria-label="Activity"
                    size="sm"
                    value={group.activityPercent}
                    className="grid-cols-[minmax(0,1fr)_auto] items-center text-xs [grid-template-areas:'track_output']"
                  >
                    <Meter.Track><Meter.Fill /></Meter.Track>
                    <Meter.Output />
                  </Meter>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ScreenshotViewer groups={groups} openAt={openAt} onChange={setOpenAt} formatTime={formatTime} />

      <ConfirmDialog
        open={confirming}
        title="Delete screenshots?"
        body={
          `${selected.size} capture${selected.size === 1 ? '' : 's'} (${screenshotIds.length} ` +
          `screenshot${screenshotIds.length === 1 ? '' : 's'}) will be permanently deleted. This cannot be undone.`
        }
        cancelLabel="Cancel"
        confirmLabel={deleting ? 'Deleting…' : 'Delete'}
        pending={deleting}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
