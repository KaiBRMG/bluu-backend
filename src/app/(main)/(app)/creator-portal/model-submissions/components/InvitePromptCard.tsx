'use client';

import { useState } from 'react';
import { MailPlus } from 'lucide-react';
import { Button } from '@heroui/react';
import { CornerCard } from '@/components/CornerCard';

/**
 * "Email them their onboarding link?", raised the moment an application is
 * approved. A corner card and not a dialog: a reviewer approving a run of
 * applicants keeps working the queue and answers it when they choose.
 */
export function InvitePromptCard({ name, resend, onSend, onDismiss }: {
  name: string;
  /** The applicant was already sent a link. This send replaces it. */
  resend: boolean;
  onSend: () => Promise<void>;
  onDismiss: () => void;
}) {
  const [sending, setSending] = useState(false);
  const first = name.trim().split(/\s+/)[0] || name;

  return (
    <CornerCard
      icon={MailPlus}
      title={resend ? `Send ${first} a new onboarding link?` : `Email ${first} their onboarding link?`}
      onDismiss={onDismiss}
      actions={
        <>
          <Button variant="tertiary" onPress={onDismiss}>Not now</Button>
          <Button isPending={sending} onPress={() => { setSending(true); void onSend().finally(() => setSending(false)); }}>
            {resend ? 'Send new link' : 'Send email'}
          </Button>
        </>
      }
    >
      <p>
        Sends “Welcome to BLUU ROCK 🎉” from hello@bluurock.com to the address on their application, with a
        personal link to their onboarding form.{resend && ' The previous link stops working.'}
      </p>
    </CornerCard>
  );
}
