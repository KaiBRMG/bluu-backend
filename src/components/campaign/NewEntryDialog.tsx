'use client';

import { useState } from 'react';
import { Button, Modal, toast } from '@heroui/react';
import { AccountField, FanField } from '@/components/fans/FanField';
import { EMPTY_FAN_PICK, isFanPickComplete, type FanPickValue } from '@/components/fans/fanPick';
import { accountSummary, showAccountSummary, useWizardAccount } from '@/components/fans/wizardAccount';
import { parseMoney } from '@/components/filters/MoneyField';
import { CreatorCombobox } from '@/components/analytics/CreatorCombobox';
import { OptionSelect } from '@/components/filters/OptionSelect';
import type { EntryWrites } from '@/hooks/useCampaignEntries';
import { formatAmount, type Creator, type CRType } from '@/lib/campaignTracking';
import { formatDueDay } from '@/lib/utils/dayFormat';
import { EntryFields } from './EntryFields';
import { EMPTY_DRAFT, entryInput, hasDueDate, problemsOf, typeLabel, type EntryDraft } from './entryModel';

/** Fill it in, read it back, send. Mounted only while open, so each one starts empty. */
export function NewEntryDialog({ title, types, creators, creatorId, note, onCreate, onClose }: {
  title: string;
  types: readonly CRType[];
  creators: Creator[];
  /** Who the page is already showing, if anyone. */
  creatorId: string | null;
  /** What happens next, shown while checking. */
  note?: string;
  onCreate: EntryWrites['create'];
  onClose: () => void;
}) {
  const zoneOf = (id: string) => creators.find(c => c.creatorID === id)?.defaultTimezone ?? '';
  const [type, setType] = useState<CRType | null>(null);
  const [creatorID, setCreatorID] = useState(creatorId ?? '');
  const [accountId, setAccountId] = useState('');
  const [fan, setFan] = useState<FanPickValue>(EMPTY_FAN_PICK);
  // A due date belongs to the creator's day, so it starts in their timezone.
  const [draft, setDraft] = useState<EntryDraft>(() => ({ ...EMPTY_DRAFT, dueDateTimezone: zoneOf(creatorId ?? '') }));
  const [tried, setTried] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);

  const wizard = useWizardAccount(creatorID, accountId);
  const full = { ...draft, fanName: fan.fanName, profileLink: fan.profileLink };
  const problems = problemsOf(full, true);
  const ready = type !== null && wizard.account !== null && isFanPickComplete(fan, wizard.platform) && problems.size === 0;
  const name = creators.find(c => c.creatorID === creatorID)?.stageName ?? '';

  const chooseCreator = (id: string) => {
    setCreatorID(id);
    setAccountId('');
    setDraft(prev => ({ ...prev, dueDateTimezone: zoneOf(id) || prev.dueDateTimezone }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!ready || !type) {
      setTried(true);
      return;
    }
    if (!reviewing) {
      setReviewing(true);
      return;
    }
    setSending(true);
    try {
      await onCreate({
        ...entryInput(type, full), type, creatorID, accountId: wizard.account?.creatorID,
        ...(type === 'Call' && { callType: draft.callType }),
      });
      toast.success(`${typeLabel(type)} added`, { description: `${fan.fanName}, for ${name}` });
      onClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not add it');
      setSending(false);
    }
  };

  const facts: [string, string | null][] = !type ? [] : [
    ['Type', [typeLabel(type), type === 'Call' && draft.callType].filter(Boolean).join(' · ')],
    ['Creator', name],
    ['Account', showAccountSummary(wizard) ? accountSummary(wizard.account) : null],
    ['Fan', fan.fanName],
    ['Profile', fan.profileLink],
    ['Total', formatAmount(parseMoney(draft.totalAmount) || 0)],
    ['Paid', formatAmount(parseMoney(draft.amountPaid) || 0)],
    ['Description', draft.description],
    ['Length', draft.length],
    ['Address', draft.address],
    ['Social', [draft.socialPlatform, draft.socialUsername].filter(Boolean).join(' · ')],
    [type === 'Call' ? 'Call time' : 'Due date', hasDueDate(type) ? formatDueDay(entryInput(type, full).dueDate as string | null) : null],
    ['Time zone', hasDueDate(type) && draft.dueDay ? draft.dueDateTimezone : null],
  ];

  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open && !sending) onClose(); }} isDismissable={false} isKeyboardDismissDisabled={sending}>
      <Modal.Container scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <form onSubmit={e => void submit(e)} noValidate className="contents">
            <Modal.Header>
              <Modal.Heading>{reviewing ? 'Check and add' : title}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4">
              {reviewing ? (
                <>
                  {note && <p className="text-sm text-muted">{note}</p>}
                  <dl className="divide-y divide-separator">
                    {facts.filter(([, value]) => value).map(([label, value]) => (
                      <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4 py-2.5 text-sm">
                        <dt className="text-muted">{label}</dt>
                        <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <OptionSelect
                      label="Type" isRequired placeholder="Choose a type" value={type ?? ''} onChange={next => setType(next as CRType)}
                      options={types.map(value => ({ value, label: typeLabel(value) }))} isInvalid={tried && !type}
                    />
                    <CreatorCombobox
                      showLabel isRequired variant="secondary" className="w-full" placeholder="Choose a creator"
                      value={creatorID} onChange={next => { if (next) chooseCreator(next); }} creators={creators} isInvalid={tried && !creatorID}
                    />
                  </div>
                  <AccountField wizard={wizard} value={accountId} onChange={setAccountId} isInvalid={tried && !accountId} />
                  {(!wizard.needsChoice || wizard.account) && (
                    <FanField
                      creatorId={creatorID} accountId={wizard.account?.creatorID} platform={wizard.platform}
                      value={fan} onChange={setFan} showErrors={tried}
                    />
                  )}
                  <EntryFields
                    type={type ?? types[0]} draft={draft} creating problems={tried ? problems : new Set()}
                    onChange={changes => setDraft(prev => ({ ...prev, ...changes }))}
                  />
                </>
              )}
            </Modal.Body>
            <Modal.Footer>
              {reviewing
                ? <Button variant="tertiary" onPress={() => setReviewing(false)} isDisabled={sending}>Back</Button>
                : <Button variant="tertiary" onPress={onClose}>Cancel</Button>}
              <Button type="submit" isPending={sending}>{reviewing ? 'Add' : 'Next'}</Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
