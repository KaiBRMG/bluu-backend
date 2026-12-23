'use client';

import { useEffect, useState } from 'react';
import { Card } from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { safeTimezone } from '@/lib/utils/timezone';
import { cn } from '@/lib/utils';

const DEFAULT_ADDITIONAL_TZS = ['Africa/Johannesburg', 'Asia/Manila'];

function formatClockTime(tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTimezone(tz),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

function shortTzLabel(tz: string): string {
  const city = tz.split('/').pop()?.replace(/_/g, ' ') ?? tz;
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: safeTimezone(tz), timeZoneName: 'shortOffset' });
  const gmtPart = formatter.formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value ?? '';
  return `${city} ${gmtPart}`;
}

function tzOffsetMinutes(tz: string): number {
  const now = new Date();
  const localMs = new Date(now.toLocaleString('en-US', { timeZone: safeTimezone(tz) })).getTime();
  return Math.round((localMs - now.getTime()) / 60000);
}

/**
 * The reader's own time and the team's other zones. `additionalTimezones`
 * absent means the defaults; `[]` means the user cleared them. A zone at the
 * same offset as the reader's own is not repeated.
 */
export function LocalTimeCard() {
  const { userData } = useUserData();
  const primaryTz = userData?.timezone ?? '';

  const storedAdditional = userData?.additionalTimezones;
  const primaryOffsetMin = primaryTz ? tzOffsetMinutes(primaryTz) : null;
  const additionalPool = storedAdditional !== undefined ? storedAdditional : DEFAULT_ADDITIONAL_TZS;
  const effectiveAdditional = additionalPool.filter(
    tz => tz && (primaryOffsetMin === null || tzOffsetMinutes(tz) !== primaryOffsetMin),
  );

  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 10_000);
    return () => clearInterval(id);
  }, []);

  return (
    <Card>
      <Card.Header>
        <Card.Title>Local time</Card.Title>
      </Card.Header>
      <Card.Content>
        <dl className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <dt className={cn('order-last', primaryTz ? 'text-sm text-muted' : 'text-xs text-warning')}>
              {primaryTz ? shortTzLabel(primaryTz) : 'Time zone not configured'}
            </dt>
            <dd className="text-2xl font-bold tabular-nums tracking-tight">{primaryTz ? formatClockTime(primaryTz) : '--:--'}</dd>
          </div>
          {effectiveAdditional.map(tz => (
            <div key={tz} className="flex items-baseline gap-2">
              <dt className="order-last text-sm text-muted">{shortTzLabel(tz)}</dt>
              <dd className="text-2xl font-bold tabular-nums tracking-tight">{formatClockTime(tz)}</dd>
            </div>
          ))}
        </dl>
      </Card.Content>
    </Card>
  );
}
