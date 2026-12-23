'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, ComboBox, Description, FieldError, Input, Label, ListBox, TextField } from '@heroui/react';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { FAN_NAME_MAX, FAN_NAME_SOURCE_LABEL, FAN_PLATFORM_LABEL, cleanFanName, parseFanLink, type FanPlatform } from '@/lib/fans/fanIdentity';
import { EMPTY_FAN_PICK, FAN_COPY, fanIdentity, hitMeta, pickPlatform, useFanLookup, type AccountRef, type FanPickValue } from './fanPick';
import { platformLabel, type WizardAccount } from './wizardAccount';

/** Which of the creator's accounts the entry is for. Nothing when there is only one. */
export function AccountField({ wizard, value, onChange, isInvalid }: {
  wizard: WizardAccount;
  value: string;
  onChange: (accountId: string) => void;
  isInvalid: boolean;
}) {
  if (!wizard.needsChoice) return null;
  return (
    <div className="flex flex-col gap-1">
      <OptionSelect
        label="Account" isRequired placeholder="Choose an account" value={value} onChange={onChange} isInvalid={isInvalid}
        options={wizard.accounts.map(a => ({ value: a.creatorID, label: `${platformLabel(a.platform)} · ${a.stageName}` }))}
      />
      <p className="text-xs text-muted">Where the fan is. Their profile link must be on this account’s platform.</p>
    </div>
  );
}

/**
 * The fan step of a new custom request or campaign, on HeroUI. The rules are
 * `fanPick.ts`'s: the fan base is searched first, on the chosen account's
 * platform, and no fan is ever left without a name.
 */
export function FanField({ creatorId, accountId, platform = 'onlyfans', value, onChange, showErrors }: {
  creatorId: string;
  /** The chosen account (the creator or a sub-account). Defaults to the creator. */
  accountId?: string;
  /** The account's fan platform; `null` for an account on `other`, which has no fan base. */
  platform?: FanPlatform | null;
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  /** Set after a failed Next. */
  showErrors: boolean;
}) {
  // Every change carries the platform it was made on; a pick from another one is not a pick.
  const change = (next: FanPickValue) => onChange({ ...next, platform });
  const current = pickPlatform(value) === platform ? value : EMPTY_FAN_PICK;
  const account = { creatorId, accountId: accountId || creatorId };

  if (platform !== null && current.mode === 'existing' && current.hit) {
    const { hit } = current;
    return (
      <>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Fan</span>
          <div className="flex items-center gap-3 rounded-2xl bg-default py-2 pr-2 pl-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{hit.name ?? fanIdentity(hit)}</p>
              <p className="truncate text-xs text-muted">{hitMeta(hit)}</p>
            </div>
            <Button size="sm" variant="ghost" onPress={() => change(EMPTY_FAN_PICK)}>Change</Button>
          </div>
        </div>
        <NameField
          value={current} onChange={change} showErrors={showErrors} autoFocus={!hit.name}
          help={hit.name
            ? `${FAN_NAME_SOURCE_LABEL[hit.nameSource ?? 'customs']} in the fan base. Change it to use a different name here.`
            : 'This fan has no name yet. The name you enter becomes their name.'}
        />
      </>
    );
  }
  if (platform === null || current.mode === 'new') {
    return <NewFan account={account} platform={platform} value={current} onChange={change} showErrors={showErrors} />;
  }
  return <FanSearch account={account} platform={platform} onChange={change} showErrors={showErrors} />;
}

const NEW_FAN = '__new';

function FanSearch({ account, platform, onChange, showErrors }: {
  account: AccountRef;
  platform: FanPlatform;
  onChange: (value: FanPickValue) => void;
  showErrors: boolean;
}) {
  const [text, setText] = useState('');
  const q = text.trim();
  const { hits, error } = useFanLookup(q, account, platform);
  const link = parseFanLink(q, platform);
  const wrongPlatform = link && link.platform !== platform ? link.platform : null;

  let status = 'Search the fan base first, or add a new fan from the list.';
  if (wrongPlatform) status = `That is a ${FAN_PLATFORM_LABEL[wrongPlatform]} link. This account is on ${FAN_PLATFORM_LABEL[platform]}.`;
  else if (error) status = error;
  else if (hits === null) status = 'Searching…';
  else if (hits.length === 0) {
    if (q) status = link ? 'This fan is not in the fan base yet.' : `No fan called “${q}”.`;
    else status = account.creatorId ? 'No fans on record for this account yet.' : 'Choose the creator to see their fans, or search.';
  }

  const rows = [
    ...(wrongPlatform || error ? [] : hits ?? []).map(hit => ({ id: hit.fanKey, name: hit.name ?? fanIdentity(hit), meta: hitMeta(hit) })),
    ...(wrongPlatform ? [] : [{ id: NEW_FAN, name: link ? 'Add a new fan with this link' : 'Add a new fan', meta: '' }]),
  ];

  const choose = (key: unknown) => {
    if (key === NEW_FAN) {
      onChange({ mode: 'new', hit: null, fanName: link ? '' : q, profileLink: link ? q : '' });
      return;
    }
    const hit = hits?.find(h => h.fanKey === key);
    if (hit) onChange({ mode: 'existing', hit, fanName: hit.name ?? '', profileLink: hit.profileLink });
  };

  return (
    // `items` turns the built-in filtering off (the server searches), and the
    // custom value keeps what was typed when the field loses focus. A link to
    // the wrong platform leaves no rows, which closes the list over the message.
    <ComboBox
      fullWidth isRequired variant="secondary" validationBehavior="aria" allowsCustomValue
      items={rows} inputValue={text} onInputChange={setText} selectedKey={null} onSelectionChange={choose}
      isInvalid={showErrors || wrongPlatform !== null || error !== null}
    >
      <Label>Fan</Label>
      <ComboBox.InputGroup>
        <Input placeholder={FAN_COPY[platform].search} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <Description>{status}</Description>
      <FieldError>{wrongPlatform || error ? status : 'Choose a fan, or add a new one.'}</FieldError>
      <ComboBox.Popover>
        {/* The open list covers the description, so it says it too. */}
        {rows.length === 1 && <p className="px-3 pt-3 text-xs text-muted">{status}</p>}
        <ListBox items={rows}>
          {row => (
            <ListBox.Item id={row.id} textValue={row.name}>
              {row.id === NEW_FAN ? (
                <span className="flex items-center gap-2"><Plus className="size-4 text-muted" aria-hidden /> {row.name}</span>
              ) : (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{row.name}</span>
                  <span className="truncate text-xs text-muted">{row.meta}</span>
                </span>
              )}
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}

function NameField({ value, onChange, showErrors, help, autoFocus }: {
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  showErrors: boolean;
  help: string;
  autoFocus?: boolean;
}) {
  return (
    <TextField
      fullWidth isRequired variant="secondary" validationBehavior="aria" maxLength={FAN_NAME_MAX} autoFocus={autoFocus}
      isInvalid={showErrors && !cleanFanName(value.fanName)}
      value={value.fanName} onChange={fanName => onChange({ ...value, fanName })}
    >
      <Label>Fan name</Label>
      <Input />
      <Description>{help}</Description>
      <FieldError>Give the fan a name.</FieldError>
    </TextField>
  );
}

function NewFan({ account, platform, value, onChange, showErrors }: {
  account: AccountRef;
  platform: FanPlatform | null;
  value: FanPickValue;
  onChange: (value: FanPickValue) => void;
  showErrors: boolean;
}) {
  const typed = value.profileLink.trim();
  const link = platform && parseFanLink(typed, platform);
  const wrongPlatform = link && link.platform !== platform ? link.platform : null;
  const key = link && !wrongPlatform ? link.key : null;
  // A pasted link may belong to a fan who is already in the fan base.
  const { hits } = useFanLookup(typed, account, platform ?? 'onlyfans', Boolean(key));
  const known = key ? hits?.find(h => h.fanKey === key || (link?.fanId && h.fanId === link.fanId)) ?? null : null;
  const set = (changes: Partial<FanPickValue>) => onChange({ ...value, mode: 'new', hit: null, ...changes });

  let help = 'Their profile on the platform this account is on.';
  if (platform && !typed) help = FAN_COPY[platform].help;
  else if (platform && !key) help = `Not a ${FAN_PLATFORM_LABEL[platform]} profile link, so this will not join the fan base.`;
  else if (platform === 'onlyfans' && link?.handle) help = 'A handle link works, but cannot be matched to purchases until an admin links the id.';
  else if (platform) help = 'New to the fan base.';

  return (
    <>
      <div className="flex flex-col gap-1">
        <TextField
          fullWidth isRequired variant="secondary" validationBehavior="aria" autoFocus={platform !== null && !typed}
          isInvalid={wrongPlatform !== null || (showErrors && !typed)}
          value={value.profileLink} onChange={profileLink => set({ profileLink })}
        >
          <Label>{platform ? 'New fan’s profile link' : 'Fan’s profile link'}</Label>
          <Input placeholder={platform ? FAN_COPY[platform].link : undefined} />
          {!known && <Description>{help}</Description>}
          <FieldError>
            {wrongPlatform && platform
              ? `That is a ${FAN_PLATFORM_LABEL[wrongPlatform]} link. Paste their ${FAN_PLATFORM_LABEL[platform]} profile, or choose another account.`
              : 'Paste the fan’s profile link.'}
          </FieldError>
        </TextField>
        {known && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            Already in the fan base{known.name && ` as ${known.name}`}.
            <Button
              size="sm" variant="secondary"
              onPress={() => onChange({ mode: 'existing', hit: known, fanName: known.name ?? value.fanName, profileLink: known.profileLink })}
            >
              Use this fan
            </Button>
          </div>
        )}
        {platform && (
          <Button size="sm" variant="ghost" className="self-start" onPress={() => onChange(EMPTY_FAN_PICK)}>Search the fan base</Button>
        )}
      </div>
      <NameField
        value={value} onChange={next => set({ fanName: next.fanName })} showErrors={showErrors}
        help={platform ? 'What the team calls this fan. It becomes their name in the fan base.' : 'What the team calls this fan.'}
      />
    </>
  );
}
