'use client';

import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button, Link, Tooltip, toast } from '@heroui/react';
import { useCopied } from '@/hooks/useCopied';
import { cn } from '@/lib/utils';

/** Icon button that copies a URL to the clipboard with a toast + check swap. */
export function CopyLinkButton({ url }: { url: string }) {
  const [copied, copy] = useCopied();

  return (
    <Tooltip delay={300}>
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label="Copy link"
        onPress={async () => {
          if (await copy(url)) toast.success('Link copied');
          else toast.danger('Failed to copy link');
        }}
      >
        {copied ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
      </Button>
      <Tooltip.Content>Copy link</Tooltip.Content>
    </Tooltip>
  );
}

/**
 * Truncated clickable link (opens in the system browser — Electron routes
 * window.open there) with a copy button beside it. Renders nothing when the
 * URL is empty so optional fields disappear cleanly.
 */
export function LinkWithCopy({ url, label, className }: {
  url: string;
  label?: string; // display text; defaults to the URL itself
  className?: string;
}) {
  if (!url) return null;

  return (
    <span className={cn('inline-flex min-w-0 max-w-full items-center gap-1', className)}>
      <Link
        className="block min-w-0 truncate text-sm text-accent"
        onPress={() => window.open(url, '_blank', 'noopener,noreferrer')}
      >
        {label || url}
      </Link>
      <CopyLinkButton url={url} />
    </span>
  );
}
