'use client';

import { useMemo } from 'react';
import { Link as LinkIcon } from 'lucide-react';
import { Button, Card, Link, Skeleton, Tooltip, toast } from '@heroui/react';
import { Button as RowButton } from 'react-aria-components';
import { useResources } from '@/hooks/useResources';
import { usePinnedResources } from '@/hooks/usePinnedResources';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { normaliseResourceUrl } from '@/lib/resourceUrl';
import type { ResourceDocument } from '@/types/resource';

const RESOURCES_HREF = '/applications/apps-resources';
const MAX_PINNED = 10;

function PinnedDocIcon({ icon }: { icon: ResourceDocument['icon'] }) {
  if (!icon) return <span className="flex size-5 shrink-0 items-center justify-center text-xs text-muted" aria-hidden>•</span>;
  if (icon.type === 'emoji') {
    return <span className="flex size-5 shrink-0 items-center justify-center text-sm leading-none" aria-hidden>{icon.value}</span>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={icon.value} alt="" className="size-5 shrink-0 rounded-sm object-cover" />;
}

function PinnedRow({ doc }: { doc: ResourceDocument }) {
  // The Resources link rule (`lib/resourceUrl.ts`): a web address or nothing,
  // never a relative path into the app.
  const targetUrl = normaliseResourceUrl(doc.url ?? doc.notionPageUrl ?? '');
  const name = doc.name || 'Untitled';

  const copyLink = async () => {
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      toast.success('Link copied');
    } catch {
      toast.danger('Could not copy link');
    }
  };

  return (
    <li className="relative flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors focus-within:bg-fill-hover hover:bg-fill-hover">
      {/* The row opens the resource; only the copy button sits above it. With
          no usable link there is nothing to open or copy, so neither is a control. */}
      {targetUrl && (
        <RowButton
          aria-label={`Open ${name}`}
          onPress={() => window.open(targetUrl, '_blank', 'noopener,noreferrer')}
          className="absolute inset-0 cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
      )}
      <PinnedDocIcon icon={doc.icon} />
      <span className="pointer-events-none flex-1 truncate text-sm font-medium">{name}</span>
      {targetUrl ? (
        <Tooltip>
          <Button isIconOnly size="sm" variant="ghost" aria-label={`Copy link to ${name}`} onPress={() => void copyLink()} className="relative text-muted">
            <LinkIcon className="size-3.5" aria-hidden />
          </Button>
          <Tooltip.Content placement="top">Copy link</Tooltip.Content>
        </Tooltip>
      ) : (
        <span className="text-xs text-muted">No link</span>
      )}
    </li>
  );
}

/**
 * The resources the reader pinned, in pin order, at most ten. A pin whose
 * resource is no longer shared with them simply disappears.
 */
export function PinnedResourcesCard() {
  const { documents, loading, error, refresh } = useResources();
  const { pinned } = usePinnedResources();
  useBootPhase('home-resources', loading);

  const pinnedDocs = useMemo(() => {
    if (!documents) return [];
    const byId = new Map(documents.map(d => [d.id, d]));
    return pinned
      .map(id => byId.get(id))
      .filter((d): d is ResourceDocument => !!d)
      .slice(0, MAX_PINNED);
  }, [documents, pinned]);

  return (
    <Card>
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title>Pinned resources</Card.Title>
        {pinnedDocs.length > 0 && <Link href={RESOURCES_HREF} className="text-sm">Manage</Link>}
      </Card.Header>
      <Card.Content>
        {loading && pinnedDocs.length === 0 ? (
          <div className="flex flex-col gap-2" aria-hidden>
            {[0, 1, 2].map(i => <Skeleton key={i} className="h-9 w-full rounded-lg" />)}
          </div>
        ) : error && !documents ? (
          <p role="alert" className="text-sm text-muted">
            Could not load your pinned resources. <Link onPress={refresh}>Try again</Link>
          </p>
        ) : pinnedDocs.length === 0 ? (
          <p className="text-sm text-muted">
            No pinned resources yet. Pin the ones you use most from <Link href={RESOURCES_HREF}>Resources</Link>.
          </p>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {pinnedDocs.map(doc => <PinnedRow key={doc.id} doc={doc} />)}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
}
