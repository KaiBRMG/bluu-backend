"use client";

import { useRouter } from 'next/navigation';
import { Focus, Megaphone } from 'lucide-react';
import { Button, Link } from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { isFreelancer } from '@/lib/userAccess';
import OnboardingCard from '../_components/OnboardingCard';

const PERMISSIONS = [
  {
    icon: Focus,
    title: 'Screen capturing',
    body: 'Screenshots are taken of your screen while you are clocked in and tracking time.',
  },
  {
    icon: Megaphone,
    title: 'Notifications',
    body: 'Receive real-time desktop notifications.',
  },
];

export default function PermissionsPage() {
  const router = useRouter();
  const { userData } = useUserData();
  // A freelancer's name step is already saved, so there is nothing to go back to.
  const freelancer = isFreelancer(userData);

  return (
    <OnboardingCard
      path="/onboarding/permissions"
      footer={
        <div className="flex justify-between gap-3">
          {freelancer ? (
            <span />
          ) : (
            <Button variant="tertiary" onPress={() => router.push('/onboarding/welcome')}>
              Back
            </Button>
          )}
          <Button onPress={() => router.push('/onboarding/permission/screen')}>Next</Button>
        </div>
      }
    >
      <h1 className="text-lg font-semibold">Two permissions to set up</h1>
      <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-muted">
        Bluu Backend needs these from your operating system to work. We&apos;ll walk you
        through them one at a time.
      </p>

      <ul className="mt-6 flex flex-col gap-4">
        {PERMISSIONS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex items-start gap-3">
            <Icon className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-medium">{title}</h2>
              <p className="mt-0.5 text-sm leading-relaxed text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ul>

      {/* Employees read this on the terms step, which a freelancer never sees. */}
      {freelancer && (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          You&apos;ve been given time tracking.{' '}
          <Link href="/terms" target="_blank" rel="noopener noreferrer" className="inline text-sm underline">
            Part B of the terms
          </Link>{' '}
          explains exactly what the app records while you&apos;re clocked in.
        </p>
      )}
    </OnboardingCard>
  );
}
