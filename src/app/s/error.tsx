'use client';

import { SharedLinkError } from '@/components/public/SharedLinkError';

export default function SharedSnipError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return <SharedLinkError error={error} area="shared-snip" />;
}
