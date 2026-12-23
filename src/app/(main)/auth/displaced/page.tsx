"use client";

import { useRouter } from 'next/navigation';
import { Button } from '@heroui/react';
import { AuthScreen } from '@/components/auth/AuthScreen';

export default function DisplacedPage() {
  const router = useRouter();

  return (
    <AuthScreen
      title="Signed out"
      description="You were signed out because your account was signed in on another device. Only one active session is allowed at a time."
    >
      <Button variant="primary" size="lg" fullWidth onPress={() => router.replace('/')}>
        Back to sign in
      </Button>
    </AuthScreen>
  );
}
