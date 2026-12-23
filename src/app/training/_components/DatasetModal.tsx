'use client';

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { zipSync } from 'fflate';
import { Button, Modal, Skeleton, Spinner, Tabs, buttonVariants } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { DATASETS, type DatasetId } from '@/lib/training/modules';
import type { DatasetView, DatasetsResponse } from '@/lib/training/types';
import { api } from '../_lib/api';

interface DatasetModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** API base for the test: `/api/training/modules/{m}/tests/{t}`. */
  base: string;
  /** The identities this test offers. */
  identities: DatasetId[];
  /** The tab to open on. Read once: the parent mounts a fresh modal for each opening. */
  initial: DatasetId | null;
}

type Zip = { state: 'idle' } | { state: 'working'; done: number; total: number } | { state: 'done'; failed: string[] };

/**
 * The reference images, one tab per identity. Each image downloads on its own,
 * and **Download all** zips the tab in THIS browser from the signed URLs — no
 * bytes cross a function (rule 9i). A file that fails is named with a Retry and
 * the rest still zip. Only the open tab's images are fetched and signed.
 */
export function DatasetModal({ open, onOpenChange, base, identities, initial }: DatasetModalProps) {
  const [active, setActive] = useState<DatasetId>(initial ?? identities[0]);
  const [loaded, setLoaded] = useState<Partial<Record<DatasetId, DatasetView>>>({});
  const [error, setError] = useState('');
  const [zip, setZip] = useState<Zip>({ state: 'idle' });
  const retried = useRef(new Set<DatasetId>());

  // A failed image marks its tab stale, which re-runs the fetch below for that tab only.
  const [stale, setStale] = useState<Partial<Record<DatasetId, number>>>({});
  const staleNow = stale[active] ?? 0;

  useEffect(() => {
    if (!open || (loaded[active] && staleNow === 0)) return;
    let cancelled = false;
    api<DatasetsResponse>(`${base}/datasets?identity=${active}`)
      .then((res) => {
        if (cancelled) return;
        setLoaded((l) => ({ ...l, [active]: res.datasets[0] }));
        setStale((st) => ({ ...st, [active]: 0 }));
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load these images.');
      });
    return () => {
      cancelled = true;
    };
    // `loaded` is read to skip a tab already fetched; it must not re-run the fetch when it fills in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active, base, staleNow]);

  const view = loaded[active];

  async function downloadAll(only?: string[]) {
    if (!view) return;
    const images = only ? view.images.filter((i) => only.includes(i.id)) : view.images;
    setZip({ state: 'working', done: 0, total: images.length });
    const files: Record<string, Uint8Array> = {};
    const failed: string[] = [];
    let done = 0;
    for (const img of images) {
      try {
        const res = await fetch(img.downloadUrl);
        if (!res.ok) throw new Error(String(res.status));
        files[img.name] = new Uint8Array(await res.arrayBuffer());
      } catch {
        failed.push(img.id);
      }
      setZip({ state: 'working', done: ++done, total: images.length });
    }
    if (Object.keys(files).length > 0) {
      // Images are already compressed: store, do not deflate.
      const blob = new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${DATASETS[active].label} dataset.zip`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    setZip({ state: 'done', failed });
  }

  const refetch = () => {
    setError('');
    setStale((st) => ({ ...st, [active]: (st[active] ?? 0) + 1 }));
  };

  const failedNames = zip.state === 'done' ? view?.images.filter((i) => zip.failed.includes(i.id)).map((i) => i.name) : [];

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="h-full w-5xl max-w-full">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Datasets</Modal.Heading>
            <p className="text-sm text-muted">
              Use only the dataset assigned to each image. Do not mix references between identities.
            </p>
          </Modal.Header>
          {/* The tabs and Download all stay put; only the images scroll. */}
          <Modal.Body className="flex flex-col overflow-hidden pt-4">
            <Tabs
              selectedKey={active}
              onSelectionChange={(key) => {
                setActive(key as DatasetId);
                setZip({ state: 'idle' });
                setError('');
              }}
              className="min-h-0 flex-1"
            >
              <Tabs.ListContainer className="max-w-lg shrink-0">
                <Tabs.List aria-label="Identity">
                  {identities.map((id) => (
                    <Tabs.Tab key={id} id={id}>{DATASETS[id].label}<Tabs.Indicator /></Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.ListContainer>
              <Tabs.Panel id={active} className="flex min-h-0 flex-1 flex-col gap-4 pt-2">
                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <Button isDisabled={!view} isPending={zip.state === 'working'} onPress={() => void downloadAll()}>
                    {zip.state === 'working' ? <Spinner className="activity-spinner" color="current" size="sm" /> : <Download aria-hidden />}
                    Download all
                  </Button>
                  <p className="tabular-nums" role="status">
                    {zip.state === 'working'
                      ? `Preparing ${zip.done} / ${zip.total}`
                      : zip.state === 'done' && zip.failed.length === 0
                        ? 'Downloaded.'
                        : view
                          ? `${view.images.length} images`
                          : ''}
                  </p>
                  {zip.state === 'done' && zip.failed.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3" role="alert">
                      <p className="text-warning-soft-foreground">
                        {zip.failed.length} could not be fetched: {failedNames?.slice(0, 3).join(', ')}
                        {zip.failed.length > 3 ? '…' : ''}
                      </p>
                      <Button variant="secondary" size="sm" onPress={() => void downloadAll(zip.failed)}>Retry</Button>
                    </div>
                  )}
                </div>

                <div className="scrollbar min-h-0 flex-1 overflow-y-auto">
                  {error ? (
                    <LoadError message={error} onRetry={refetch} />
                  ) : (
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5" aria-busy={!view}>
                      {!view && Array.from({ length: 10 }, (_, i) => <li key={i}><Skeleton className="aspect-3/4 rounded-xl" /></li>)}
                      {view?.images.map((img) => (
                        <li key={img.id} className="relative overflow-hidden rounded-xl border border-border bg-surface">
                          <span className="block aspect-3/4 w-full bg-background">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img.thumbUrl}
                              alt={img.name}
                              loading="lazy"
                              decoding="async"
                              className="size-full object-cover"
                              // A signed URL that has expired is replaced silently, once per tab.
                              onError={() => {
                                if (retried.current.has(active)) return;
                                retried.current.add(active);
                                setStale((st) => ({ ...st, [active]: (st[active] ?? 0) + 1 }));
                              }}
                            />
                          </span>
                          <span className="block truncate px-3 py-2 text-xs">{img.name}</span>
                          <a
                            href={img.downloadUrl}
                            data-download
                            aria-label={`Download ${img.name}`}
                            className={`${buttonVariants({ variant: 'secondary', isIconOnly: true })} absolute top-2 right-2`}
                          >
                            <Download aria-hidden />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Tabs.Panel>
            </Tabs>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
