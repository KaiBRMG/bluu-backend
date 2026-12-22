"use client";

import { useRouter } from 'next/navigation';
import { Button } from '@heroui/react';
import { AuthCard } from '@/components/auth/AuthCard';

export default function RevokedPage() {
  const router = useRouter();

  return (
    <AuthCard
      title="Your access has ended"
      description="You can no longer sign in to Bluu Backend. If you think this is a mistake, contact your team leader."
    >
      <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/')}>
        Back to sign in
      </Button>
    </AuthCard>
  );
}
