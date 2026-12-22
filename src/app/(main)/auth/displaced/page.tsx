"use client";

import { useRouter } from 'next/navigation';
import { Button } from '@heroui/react';
import { AuthCard } from '@/components/auth/AuthCard';

export default function DisplacedPage() {
  const router = useRouter();

  return (
    <AuthCard
      title="Signed out"
      description="You were signed out because your account was signed in on another device. Only one active session is allowed at a time."
    >
      <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/')}>
        Back to sign in
      </Button>
    </AuthCard>
  );
}
