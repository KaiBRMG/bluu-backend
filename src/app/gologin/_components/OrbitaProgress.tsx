'use client';

import { ProgressBar } from '@heroui/react';
import type { GoLoginOrbitaState } from '@/types/electron';

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * How far an Orbita download or install has got. The CDN does not always send a
 * length and unpacking has none, so the bar is then indeterminate: a made-up
 * percentage would be a lie.
 */
export default function OrbitaProgress({ state }: { state: GoLoginOrbitaState }) {
  const { phase, receivedBytes, totalBytes } = state;
  const downloading = phase === 'downloading';
  const known = downloading && totalBytes > 0;
  const percent = known ? Math.min(100, (receivedBytes / totalBytes) * 100) : 0;

  return (
    <div className="flex flex-col gap-2">
      <ProgressBar
        aria-label={downloading ? 'Downloading Orbita' : 'Installing Orbita'}
        {...(known ? { value: percent } : { isIndeterminate: true })}
      >
        <ProgressBar.Track>
          <ProgressBar.Fill />
        </ProgressBar.Track>
      </ProgressBar>
      <p className="text-xs tabular-nums text-muted">
        {known
          ? `${mb(receivedBytes)} of ${mb(totalBytes)} · ${Math.round(percent)}%`
          : downloading
            ? `${mb(receivedBytes)} downloaded`
            : 'Installing…'}
      </p>
    </div>
  );
}
