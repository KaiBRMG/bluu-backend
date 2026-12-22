import type { ReactNode } from 'react';
import { Card } from '@heroui/react';

/**
 * The one frame every signed-out screen uses (v2.0): the login, the signed-out
 * notices (displaced, revoked, terms updated) and the system-browser OAuth
 * pages. A centred card over the blurred backdrop, the logo, one heading, one
 * line, then the screen's own action.
 *
 * No hooks, so the server-rendered OAuth page can use it too.
 */
export function AuthCard({
  title,
  description,
  children,
}: {
  /** Omitted on the login itself, where the logo is the heading. */
  title?: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main
      className="flex min-h-screen items-center justify-center bg-background bg-cover bg-center bg-no-repeat px-4 py-10"
      style={{ backgroundImage: "url('/backgrounds/2_blur.png')" }}
    >
      <Card className="w-full max-w-md gap-0 px-8 pb-8 pt-10 sm:px-10">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG; next/image adds nothing here */}
        <img src="/logo/bluu_long.svg" alt="Bluu" className="mx-auto h-10 w-auto" />
        {title && (
          <h1 className="mt-8 text-balance text-center text-xl font-semibold">{title}</h1>
        )}
        {description && (
          <p className="mx-auto mt-3 max-w-[38ch] text-pretty text-center text-sm text-muted">{description}</p>
        )}
        {children && <div className="mt-8 flex flex-col gap-3">{children}</div>}
      </Card>
    </main>
  );
}
