import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { skeletonVariants } from '@heroui/styles';
import { BrandLogo } from '@/components/public/BrandLogo';
import { openByToken } from '@/lib/services/creatorOnboardingService';
import { OnboardingApp } from '../_components/OnboardingApp';

/**
 * The personal onboarding link.
 *
 * A server component that resolves the token through the service directly —
 * there is no public GET route to rate-limit, and nothing about the record is
 * serialised to the client except what `openByToken` chooses to project (name,
 * track, status, answers, cursor; never the email, the token hash or the
 * reviewer). The token in the path is the access control.
 *
 * Under Cache Components an uncached read must sit inside `<Suspense>`, so
 * `params` and the Firestore read live in `JoinContent`, never in the default
 * export (same split as `/s/[shareId]`). The consequence is the same too: a
 * dead link renders not-found with a 200, which only link checkers notice.
 */
export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main translate="no" className="notranslate min-h-dvh">
      <Suspense fallback={<JoinSkeleton />}>
        <JoinContent params={params} />
      </Suspense>
    </main>
  );
}

async function JoinContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const onboarding = await openByToken(token);
  if (!onboarding) notFound();
  return <OnboardingApp token={token} initial={onboarding} />;
}

/** The welcome's shape while the link is checked: the pass, then the words. */
function JoinSkeleton() {
  const bar = skeletonVariants().base();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 sm:px-8" role="status" aria-label="Loading">
      <div className="pt-6 sm:pt-9"><BrandLogo className="h-8" /></div>
      <div className="grid flex-1 items-center gap-8 pt-6 pb-44 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-16 lg:pt-4 lg:pb-16">
        <div className={`${bar} mx-auto aspect-[5/7] w-[min(66vw,17rem)] -rotate-2 rounded-3xl lg:order-2 lg:w-full`} />
        <div className="flex flex-col gap-4 lg:order-1">
          <div className={`${bar} h-10 w-3/4 rounded-xl`} />
          <div className={`${bar} h-5 w-full max-w-sm rounded-lg`} />
        </div>
      </div>
    </div>
  );
}
