'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button, InputGroup, Label, TextField, toast } from '@heroui/react';
import { useCopied } from '@/hooks/useCopied';
import { writeError } from '@/hooks/useAdminCreators';

/**
 * The creator's connection link. Telegram is the only way into the portal, so
 * this is what gets sent to them. Creating one takes effect at once, apart from
 * any Save.
 */
export function TelegramLink({ connected, initialUrl = null, onMint }: {
  connected: boolean;
  /** One already created, by the add dialog. */
  initialUrl?: string | null;
  onMint: () => Promise<string>;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [pending, setPending] = useState(false);
  const [copied, copy] = useCopied();

  const copyLink = async (value: string) => {
    if (!(await copy(value))) toast.danger('Could not copy the link');
  };

  const mint = async () => {
    setPending(true);
    try {
      const next = await onMint();
      setUrl(next);
      await copyLink(next);
    } catch (err) {
      toast.danger(writeError(err, 'Could not create a connection link'));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {url ? (
        <TextField fullWidth variant="secondary" isReadOnly value={url}>
          <Label>Connection link</Label>
          <InputGroup variant="secondary">
            <InputGroup.Input onFocus={e => e.currentTarget.select()} />
            <InputGroup.Suffix className="pr-1">
              <Button isIconOnly size="sm" variant="ghost" onPress={() => void copyLink(url)} aria-label={copied ? 'Link copied' : 'Copy link'}>
                {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </Button>
            </InputGroup.Suffix>
          </InputGroup>
        </TextField>
      ) : (
        <Button variant="secondary" size="sm" isPending={pending} onPress={() => void mint()} className="self-start">
          <Copy className="size-4" aria-hidden />
          {connected ? 'Copy new Telegram link' : 'Copy Telegram link'}
        </Button>
      )}
      <p className="text-xs text-muted">
        {url
          ? 'Works once and expires in 7 days. Creating another cancels this one.'
          : connected
            ? 'A new link is only needed if they lost their Telegram account.'
            : 'They cannot sign in until they open this link in Telegram.'}
      </p>
    </div>
  );
}
