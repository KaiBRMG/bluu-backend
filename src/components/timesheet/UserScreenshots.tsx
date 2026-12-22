'use client';

import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useUserData } from '@/hooks/useUserData';
import { useAdminScreenshots } from '@/hooks/useAdminScreenshots';
import { Card, Skeleton } from '@heroui/react';
// A thumbnail is a picture that opens, not a HeroUI button.
import { Button as RowButton } from 'react-aria-components';
import { Info } from 'lucide-react';
import { DayPicker } from './DayPicker';
import { LoadError } from '@/components/states/LoadError';
import { ScreenshotViewer } from './ScreenshotViewer';

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTime(isoString: string, timezone?: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString('en-US', {
    timeZone: timezone || undefined,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export default function UserScreenshots() {
  const { user } = useAuth();
  const { userData } = useUserData();
  const viewerTimezone = userData?.timezone || 'UTC';
  const today = toDateString(new Date());

  const [selectedDate, setSelectedDate] = useState(today);
  /** The screen on view: [capture group, screen within it]. */
  const [openAt, setOpenAt] = useState<[number, number] | null>(null);

  const userId = user?.uid ?? null;

  const { groups, loading, error, refetch } = useAdminScreenshots(
    userId,
    selectedDate,
    viewerTimezone,
  );

  return (
    <Card>
      <Card.Content className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <Info aria-hidden className="size-4 shrink-0" />
            You must contact management if you wish to delete one or more screenshots
          </p>
          <DayPicker label="Screenshots for" value={selectedDate} max={today} onChange={setSelectedDate} />
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i}>
                <Skeleton className="aspect-video w-full rounded-lg" />
                <Skeleton className="mx-auto mt-1.5 h-3 w-20 rounded-md" />
              </div>
            ))}
          </div>
        ) : error ? (
          // An error is not "no screenshots".
          <LoadError message={error} onRetry={refetch} />
        ) : groups.length === 0 ? (
          <p className="py-2 text-sm text-muted">No screenshots for this date.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {groups.map((group, groupIndex) => {
              const firstScreen = group.screens[0];
              if (!firstScreen) return null;
              const time = formatTime(group.timestampUTC, viewerTimezone);
              const count = `${group.screenCount} screen${group.screenCount !== 1 ? 's' : ''}`;

              return (
                <li key={group.captureGroup}>
                  <RowButton
                    onPress={() => setOpenAt([groupIndex, 0])}
                    aria-label={`Open screenshot from ${time}, ${count}`}
                    className="group block w-full cursor-pointer rounded-lg outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus"
                  >
                    {/* Signed Storage URLs; next/image would proxy the bytes through Vercel (rule 9i). */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={firstScreen.thumbnailUrl || firstScreen.url}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full rounded-lg border border-separator object-cover transition-opacity group-hover:opacity-80"
                    />
                    <span className="mt-1.5 block text-center text-xs text-muted tabular-nums">
                      {time} · {count}
                    </span>
                  </RowButton>
                </li>
              );
            })}
          </ul>
        )}
      </Card.Content>

      <ScreenshotViewer
        groups={groups}
        openAt={openAt}
        onChange={setOpenAt}
        formatTime={iso => formatTime(iso, viewerTimezone)}
      />
    </Card>
  );
}
