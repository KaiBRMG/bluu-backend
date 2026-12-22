'use client';

import { Toast } from '@heroui/react';

/**
 * Onboarding sits outside the app frame, which mounts the app's toast region.
 * At the top, so a message never covers the step's buttons.
 */
export default function OnboardingToasts() {
  return <Toast.Provider placement="top" />;
}
