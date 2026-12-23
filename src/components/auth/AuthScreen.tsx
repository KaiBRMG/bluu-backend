import type { ReactNode } from 'react';
import { BluuMark } from '@/components/brand/BluuMark';
import { cn } from '@/lib/utils';

/**
 * The one frame every signed-out screen uses (v2.0): the login, the signed-out
 * notices (displaced, revoked, terms updated) and the system-browser OAuth
 * pages. Flat Midnight, the screen's words and action on the left, and the two
 * u's of the logo as the feature on the right. In a narrow browser window the
 * u's move above the words.
 *
 * No hooks, so the server-rendered OAuth page can use it too.
 */
export function AuthScreen({
  title,
  description,
  children,
  showMark = true,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** False on the page that only hands the browser back to the app: just the words, centred. */
  showMark?: boolean;
}) {
  return (
    <main
      className={cn(
        'grid min-h-screen content-center gap-12 overflow-hidden bg-background px-6 py-12 sm:px-12',
        showMark
          ? 'lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-center lg:gap-20 lg:px-20 xl:gap-28 xl:px-28'
          : 'justify-items-center',
      )}
    >
      {showMark && <BluuMark className="w-full max-w-88 lg:order-last lg:max-h-[72vh] lg:max-w-none" />}
      <div className="w-full max-w-88">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG; next/image adds nothing here */}
        <img src="/logo/bluu_long.svg" alt="Bluu" width={1920} height={454} className="-ml-1.5 h-9 w-auto" />
        <h1 className="mt-10 text-balance text-3xl font-semibold">{title}</h1>
        {description && <p className="mt-3 text-pretty text-sm text-muted">{description}</p>}
        {children && <div className="mt-8 flex flex-col gap-4">{children}</div>}
      </div>
    </main>
  );
}
