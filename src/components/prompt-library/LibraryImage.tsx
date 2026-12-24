'use client';

import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A prompt's image, whole, on a quiet ground. A plain `<img>`: the URL is signed
 * and already points at a WebP of the right size, so the optimiser would only
 * route the bytes through Vercel (rule 9i).
 */
export function LibraryImage({
  src,
  alt,
  width,
  height,
  loading,
  className,
}: {
  src: string | undefined;
  alt: string;
  width?: number;
  height?: number;
  loading?: 'lazy';
  className?: string;
}) {
  // Which URL failed, not that one did: a renewed URL gets its own attempt.
  const [failed, setFailed] = useState<string | null>(null);

  if (!src || failed === src) {
    return (
      <div
        role={alt ? 'img' : undefined}
        aria-label={alt ? `${alt} (could not be loaded)` : undefined}
        className={cn('flex items-center justify-center bg-surface-secondary text-muted', className)}
      >
        <ImageOff className="size-5" aria-hidden />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
      onError={() => setFailed(src)}
      className={cn('bg-surface-secondary object-contain', className)}
    />
  );
}
