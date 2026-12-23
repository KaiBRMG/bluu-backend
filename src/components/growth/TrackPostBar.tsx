'use client';

import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Description, FieldError, Form, Input, Label, TextField, toast } from '@heroui/react';
import { parsePostLink } from '@/lib/growth/postLink';

/**
 * Paste an X post link to track it. The first read happens now, so it can take
 * up to 30 seconds. The link is parsed here only to enable the button; the
 * server parses it again and is the authority.
 */
export function TrackPostBar({ onTrack, isDisabled }: {
  onTrack: (url: string) => Promise<void>;
  isDisabled?: boolean;
}) {
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const typed = value.trim().length > 0;
  const valid = typed && parsePostLink(value) !== null;

  const submit = async () => {
    if (!valid || pending) return;
    setPending(true);
    setError(null);
    try {
      await onTrack(value);
      setValue('');
      toast.success('Tracking that post. Its first reading is already in.');
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not track that post.');
    } finally {
      setPending(false);
    }
  };

  return (
    <Form className="flex items-start gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <TextField
        className="min-w-0 flex-1"
        value={value}
        onChange={(v) => { setValue(v); setError(null); }}
        isDisabled={isDisabled}
        isReadOnly={pending}
        isInvalid={!!error}
        autoComplete="off"
      >
        <Label className="sr-only">X post link</Label>
        <Input ref={inputRef} placeholder="Paste an X post link" spellCheck={false} />
        {typed && !valid && <Description>Not an X post link yet. It looks like x.com/handle/status/1839…</Description>}
        <FieldError>{error}</FieldError>
      </TextField>
      <Button type="submit" isPending={pending} isDisabled={(!valid && !pending) || isDisabled}>
        <Plus className="size-4" aria-hidden />
        {pending ? 'Tracking' : 'Track post'}
      </Button>
    </Form>
  );
}
