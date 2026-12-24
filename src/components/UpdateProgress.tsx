import { ProgressBar } from '@heroui/react';

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** An update coming down, shared by the prompt and the manual check. */
export function UpdateProgress({ percent, transferred, total }: { percent: number; transferred: number; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <ProgressBar aria-label="Downloading the update" value={percent} isIndeterminate={total === 0}>
        <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
      </ProgressBar>
      <p className="text-xs tabular-nums text-muted">
        {total > 0
          ? `${megabytes(transferred)} of ${megabytes(total)} (${Math.round(percent)}%)`
          : 'Starting the download…'}
      </p>
    </div>
  );
}
