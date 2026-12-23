import { cn } from '@/lib/utils';

/**
 * The actions of a long public form, pinned to the thumb: above the home
 * indicator on a phone, and above whatever scrolls under it. The page leaves
 * room for it with bottom padding. `max-w-lg` lines it up with a `max-w-xl`
 * column that carries the same side padding.
 */
export function ActionBar({ children, className, innerClassName }: {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <div className={cn('fixed inset-x-0 bottom-0 z-20 border-t border-separator bg-background px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8', className)}>
      <div className={cn('mx-auto flex w-full max-w-lg flex-col gap-3', innerClassName)}>{children}</div>
    </div>
  );
}
