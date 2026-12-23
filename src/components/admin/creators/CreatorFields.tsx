'use client';

import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { FileTrigger } from 'react-aria-components';
import { Avatar, Button, Description, FieldError, Input, InputGroup, Label, TextField } from '@heroui/react';
import type { AdminCreator, CreatorInput } from '@/hooks/useAdminCreators';
import type { AccountPlatform } from '@/lib/creators/accountPlatform';
import { PlatformSelect } from './PlatformField';

export interface CreatorDraft {
  stageName: string;
  /** Without its `@`. */
  handle: string;
  platform: AccountPlatform | null;
  driveLink: string;
  photo: File | null;
}

export type DraftErrors = Partial<Record<'stageName' | 'handle' | 'platform' | 'driveLink', string>>;

/** A new creator starts on OnlyFans; an existing one shows exactly what is stored. */
export function draftOf(creator: AdminCreator | null): CreatorDraft {
  return {
    stageName: creator?.stageName ?? '',
    handle: (creator?.OFID ?? '').replace(/^@+/, ''),
    platform: creator ? creator.platform ?? null : 'onlyfans',
    driveLink: creator?.driveLink ?? '',
    photo: null,
  };
}

export function validateDraft(draft: CreatorDraft): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.stageName.trim()) errors.stageName = 'Enter a stage name';
  if (!draft.handle.trim()) errors.handle = 'Enter their handle';
  if (!draft.platform) errors.platform = 'Choose the platform this account is on';
  if (draft.driveLink.trim() && !URL.canParse(draft.driveLink.trim())) errors.driveLink = 'Enter a full link, starting with https://';
  return errors;
}

/** Only for a draft `validateDraft` found nothing wrong with. */
export function toInput(draft: CreatorDraft): CreatorInput {
  return {
    stageName: draft.stageName.trim(),
    OFID: `@${draft.handle.trim()}`,
    platform: draft.platform!,
    driveLink: draft.driveLink.trim(),
  };
}

/** The fields a creator has, for adding and for editing. */
export function CreatorFields({ draft, onChange, errors, photoURL, hideDrive, isDisabled, autoFocus }: {
  draft: CreatorDraft;
  onChange: (next: Partial<CreatorDraft>) => void;
  errors: DraftErrors;
  /** The stored photo, until another is chosen. */
  photoURL?: string | null;
  /** An AI creator makes no content, so it has no Drive folder. */
  hideDrive: boolean;
  isDisabled: boolean;
  autoFocus?: boolean;
}) {
  const preview = useObjectUrl(draft.photo) ?? photoURL ?? null;

  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar className="size-16 rounded-full">
          {preview && <Avatar.Image src={preview} alt="" />}
          <Avatar.Fallback className="rounded-full"><UserRound className="size-7 text-muted" aria-hidden /></Avatar.Fallback>
        </Avatar>
        <FileTrigger
          acceptedFileTypes={['image/jpeg', 'image/png', 'image/gif', 'image/webp']}
          onSelect={files => { const file = files?.[0]; if (file) onChange({ photo: file }); }}
        >
          <Button variant="secondary" size="sm" isDisabled={isDisabled}>{preview ? 'Change photo' : 'Choose photo'}</Button>
        </FileTrigger>
      </div>

      <TextField
        fullWidth variant="secondary" isRequired validationBehavior="aria" autoFocus={autoFocus}
        value={draft.stageName} onChange={stageName => onChange({ stageName })}
        isDisabled={isDisabled} isInvalid={!!errors.stageName}
      >
        <Label>Stage name</Label>
        <Input autoComplete="off" />
        <FieldError>{errors.stageName}</FieldError>
      </TextField>

      <TextField
        fullWidth variant="secondary" isRequired validationBehavior="aria"
        value={draft.handle} onChange={handle => onChange({ handle: handle.replace(/^@+/, '') })}
        isDisabled={isDisabled} isInvalid={!!errors.handle}
      >
        <Label>Handle</Label>
        <InputGroup variant="secondary">
          <InputGroup.Prefix>@</InputGroup.Prefix>
          <InputGroup.Input autoComplete="off" />
        </InputGroup>
        <FieldError>{errors.handle}</FieldError>
      </TextField>

      <div className="flex flex-col gap-1">
        <PlatformSelect
          label="Platform" value={draft.platform} onChange={platform => onChange({ platform })}
          isDisabled={isDisabled} isInvalid={!!errors.platform}
        />
        {errors.platform
          ? <p role="alert" className="text-xs text-danger-soft-foreground">{errors.platform}</p>
          : <p className="text-xs text-muted">Only OnlyFans accounts receive OnlyFans sales and stats.</p>}
      </div>

      {!hideDrive && (
        <TextField
          fullWidth variant="secondary" type="url" validationBehavior="aria"
          value={draft.driveLink} onChange={driveLink => onChange({ driveLink })}
          isDisabled={isDisabled} isInvalid={!!errors.driveLink}
        >
          <Label>Google Drive link</Label>
          <Input placeholder="https://drive.google.com/…" />
          {!errors.driveLink && <Description>Optional</Description>}
          <FieldError>{errors.driveLink}</FieldError>
        </TextField>
      )}
    </>
  );
}

/** A preview of a chosen file, released when it is replaced or the form closes. */
function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const next = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be created and released together
    setUrl(next);
    return () => { URL.revokeObjectURL(next); setUrl(null); };
  }, [file]);
  return url;
}
