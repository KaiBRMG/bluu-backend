'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { ImagePlus } from 'lucide-react';
import { DropZone, FileTrigger } from 'react-aria-components';
import { prepareImage } from '@/lib/prepareImage';
import { LIBRARY_IMAGE_TYPES, MAX_LIBRARY_IMAGE_BYTES } from '@/lib/promptLibraries';
import type { PromptImage } from '@/types/promptLibrary';
import { cn } from '@/lib/utils';
import { LibraryImage } from './LibraryImage';

const ACCEPT = [...LIBRARY_IMAGE_TYPES, '.heic', '.heif'];

/** The prompt's one image: drop it or choose it. Nothing is uploaded until the form is saved. */
export function ImageField({
  id,
  value,
  current,
  onChange,
  error,
  onError,
}: {
  /** Goes around the button, which is where a failed submit sends focus. */
  id: string;
  value: File | null;
  /** What is stored now, when editing. */
  current?: PromptImage | null;
  onChange: (image: File) => void;
  error?: string;
  onError: (message: string) => void;
}) {
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<string | undefined>();
  const previewRef = useRef<string | undefined>(undefined);
  const showPreview = (image: File) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(image);
    setPreview(previewRef.current);
  };
  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const pick = async (file: File | undefined) => {
    if (!file || preparing) return;
    setPreparing(true);
    // Converts HEIC and shrinks camera files, so the preview is what gets sent.
    const image = await prepareImage(file);
    setPreparing(false);
    if (!(LIBRARY_IMAGE_TYPES as readonly string[]).includes(image.type)) {
      onError('Use a JPEG, PNG, WebP, AVIF or HEIC image.');
    } else if (image.size > MAX_LIBRARY_IMAGE_BYTES) {
      onError('Keep the image under 15MB.');
    } else {
      showPreview(image);
      onChange(image);
    }
  };

  const shown = value ? preview : current?.thumbUrl;
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <p className={cn('text-sm font-medium', error && 'text-danger-soft-foreground')}>
        Image <span className="text-danger-soft-foreground" aria-hidden>*</span>
      </p>
      <DropZone
        aria-label="Drop an image here"
        getDropOperation={() => 'copy'}
        onDrop={async e => {
          const item = e.items.find(i => i.kind === 'file');
          if (item?.kind === 'file') await pick(await item.getFile());
        }}
        className={cn(
          'flex items-center gap-4 rounded-2xl border border-dashed p-3 transition-colors duration-100 motion-reduce:transition-none',
          'data-[drop-target]:border-accent data-[drop-target]:bg-accent-soft data-[focus-visible]:status-focused',
          error ? 'border-danger' : 'border-muted/60',
        )}
      >
        {shown ? (
          <LibraryImage src={shown} alt={value ? 'Chosen image' : 'Current image'} className="size-28 shrink-0 rounded-xl" />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-default" aria-hidden>
            <ImagePlus className="size-5" />
          </span>
        )}
        <p className="min-w-0 flex-1 text-xs text-muted wrap-anywhere" aria-live="polite">
          {preparing ? 'Preparing the image…' : value ? value.name : current ? 'Drop a new image to replace this one.' : 'Drop an image here, or choose one.'}
        </p>
        <FileTrigger acceptedFileTypes={ACCEPT} onSelect={files => void pick(files?.[0])}>
          <span id={id} className="shrink-0">
            <Button
              variant="secondary"
              size="sm"
              isPending={preparing}
              aria-label={shown ? 'Replace image' : 'Choose image, required'}
              aria-describedby={error ? errorId : undefined}
            >
              {shown ? 'Replace' : 'Choose image'}
            </Button>
          </span>
        </FileTrigger>
      </DropZone>
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger-soft-foreground">
          {error}
        </p>
      )}
    </div>
  );
}
