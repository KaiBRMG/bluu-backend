import { cn } from '@/lib/utils';

/**
 * The company lockup on a page read outside the app. A plain `<img>` with its
 * real size, so nothing shifts as it decodes; `self-start` because inside a
 * `flex-col` the default stretch would smear it across the column.
 */
export function BrandLogo({ className = 'h-10' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/logo/HQ2.webp" alt="Bluu Rock" width={1374} height={868} className={cn('w-auto self-start', className)} />
  );
}
