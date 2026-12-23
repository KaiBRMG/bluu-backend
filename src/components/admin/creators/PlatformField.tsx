'use client';

import { Chip } from '@heroui/react';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import {
  ACCOUNT_PLATFORMS, ACCOUNT_PLATFORM_LABEL, isAccountPlatform, type AccountPlatform,
} from '@/lib/creators/accountPlatform';

const OPTIONS = ACCOUNT_PLATFORMS.map(p => ({ value: p, label: ACCOUNT_PLATFORM_LABEL[p] }));

/**
 * The platform an account is on. It decides which OnlyFans data the account
 * receives, so it is required on a new one. `null` is an older account that was
 * never set: it shows as empty, because a default would be a guess.
 */
export function PlatformSelect({ value, onChange, ...props }: {
  value: AccountPlatform | null;
  onChange: (next: AccountPlatform) => void;
  label?: string;
  'aria-label'?: string;
  isDisabled?: boolean;
  isInvalid?: boolean;
  className?: string;
}) {
  return (
    <OptionSelect
      {...props}
      value={value ?? ''}
      options={OPTIONS}
      placeholder="Platform"
      onChange={next => { if (isAccountPlatform(next)) onChange(next); }}
    />
  );
}

/** A missing platform is a warning: it quietly leaves the account out of OnlyFans data. */
export function PlatformChip({ platform }: { platform: AccountPlatform | null | undefined }) {
  return platform
    ? <Chip size="sm">{ACCOUNT_PLATFORM_LABEL[platform]}</Chip>
    : <Chip size="sm" color="warning" variant="soft">No platform</Chip>;
}
