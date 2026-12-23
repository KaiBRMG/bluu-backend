'use client';

import { Button } from '@heroui/react';
import { DropZone, FileTrigger } from 'react-aria-components';
import { cn } from '@/lib/utils';
import { DROPZONE_ATTR } from '../_lib/useRoomGuards';

/**
 * Where a file goes in: drop it here, or choose it with the button. While
 * disabled it is marked closed, so `useRoomGuards` refuses a file dropped on it
 * instead of letting the browser open the file and unload the room.
 */
export function FileDrop({ label, isDisabled, accept, multiple, onFiles, action, children, className }: {
  /** What a screen reader hears for the drop target. */
  label: string;
  isDisabled: boolean;
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  /** The button's icon and words. */
  action: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <DropZone
      {...{ [DROPZONE_ATTR]: isDisabled ? 'off' : 'on' }}
      aria-label={label}
      isDisabled={isDisabled}
      getDropOperation={() => 'copy'}
      onDrop={async (e) => {
        const files = await Promise.all(e.items.flatMap((item) => (item.kind === 'file' ? [item.getFile()] : [])));
        if (files.length > 0) onFiles(files);
      }}
      className={cn(
        'flex items-center gap-3 rounded-2xl border border-dashed border-muted/60 p-3 transition-colors',
        'data-[drop-target]:border-accent data-[drop-target]:bg-accent-soft data-[focus-visible]:status-focused',
        className,
      )}
    >
      {children}
      <FileTrigger
        acceptedFileTypes={accept?.split(',')}
        allowsMultiple={multiple}
        onSelect={(files) => { if (files?.length) onFiles(Array.from(files)); }}
      >
        <Button variant="secondary" isDisabled={isDisabled} className="shrink-0">{action}</Button>
      </FileTrigger>
    </DropZone>
  );
}
