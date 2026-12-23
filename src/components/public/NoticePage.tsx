import { cardVariants } from '@heroui/styles';
import { BrandLogo } from './BrandLogo';

/**
 * One short message in place of a public page: a crash, or a link that does not
 * work. Safe in a server component, so a `not-found.tsx` can use it too.
 */
export function NoticePage({ icon, title, children, action, footer }: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main translate="no" className="notranslate mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-5 py-16">
      <BrandLogo />
      <div className={`${cardVariants().base()} gap-5 p-6`}>
        <span className="grid size-11 place-items-center rounded-full bg-accent-soft text-accent-soft-foreground [&>svg]:size-5" aria-hidden>
          {icon}
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold text-balance">{title}</h1>
          <p className="text-base leading-relaxed text-muted">{children}</p>
        </div>
        {action}
      </div>
      {footer && <p className="text-sm leading-relaxed text-muted">{footer}</p>}
    </main>
  );
}
