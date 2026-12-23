import { parseMoney } from '@/components/filters/MoneyField';
import { CAMPAIGN_TYPES, TYPE_LABELS, formatAmount, type CampaignEntry, type CRPriority, type CRStatus, type CRType } from '@/lib/campaignTracking';
import { cleanFanName } from '@/lib/fans/fanIdentity';

/** What the form edits, all as typed. */
export interface EntryDraft {
  fanName: string;
  profileLink: string;
  description: string;
  length: string;
  address: string;
  callType: string;
  socialPlatform: string;
  socialUsername: string;
  dueDay: string;
  dueTime: string;
  dueDateTimezone: string;
  totalAmount: string;
  amountPaid: string;
  /** Set by a manager; `''` is none. */
  priority: CRPriority | '';
}

export const EMPTY_DRAFT: EntryDraft = {
  fanName: '', profileLink: '', description: '', length: '', address: '', callType: '', socialPlatform: '', socialUsername: '',
  dueDay: '', dueTime: '', dueDateTimezone: '', totalAmount: '', amountPaid: '', priority: '',
};

export function draftOf(entry: CampaignEntry): EntryDraft {
  const [dueDay = '', dueTime = ''] = (entry.dueDate ?? '').split('T');
  return {
    fanName: entry.fanName ?? '',
    profileLink: entry.profileLink ?? '',
    description: entry.description ?? '',
    length: entry.length ?? '',
    address: entry.address ?? '',
    callType: entry.callType ?? '',
    socialPlatform: entry.socialPlatform ?? '',
    socialUsername: entry.socialUsername ?? '',
    dueDay,
    dueTime: dueTime.slice(0, 5),
    dueDateTimezone: entry.dueDateTimezone ?? '',
    totalAmount: String(entry.totalAmount ?? 0),
    amountPaid: String(entry.amountPaid ?? 0),
    priority: entry.priority ?? '',
  };
}

export const hasLength = (type: CRType) => type === 'CR' || type === 'Call' || type === 'BFE';
export const hasDueDate = (type: CRType) => type === 'CR' || type === 'Call' || type === 'Item';

/** The fields this type of entry has, as the API takes them. Check the draft with `problemsOf` first. */
export function entryInput(type: CRType, draft: EntryDraft): Record<string, string | number | null> {
  const { dueDay, dueTime } = draft;
  return {
    fanName: draft.fanName,
    profileLink: draft.profileLink,
    description: draft.description,
    totalAmount: parseMoney(draft.totalAmount) || 0,
    amountPaid: parseMoney(draft.amountPaid) || 0,
    ...(hasLength(type) && { length: draft.length }),
    ...(type === 'Item' && { address: draft.address }),
    ...(type === 'Call' && { socialPlatform: draft.socialPlatform, socialUsername: draft.socialUsername }),
    ...(hasDueDate(type) && {
      dueDate: dueDay ? (type === 'Call' && dueTime ? `${dueDay}T${dueTime}` : dueDay) : null,
      dueDateTimezone: draft.dueDateTimezone || null,
    }),
  };
}

/** Only the fields whose value differs, so nothing else in the record can be disturbed. */
export function changedInput(type: CRType, from: EntryDraft, to: EntryDraft) {
  const before = entryInput(type, from);
  return {
    ...Object.fromEntries(Object.entries(entryInput(type, to)).filter(([key, value]) => value !== before[key])),
    // Only a manager's form shows these two.
    ...(to.priority !== from.priority && { priority: to.priority || null }),
    ...(to.callType !== from.callType && { callType: to.callType }),
  };
}

export type Problem = 'fanName' | 'description' | 'totalAmount' | 'amountPaid';

export function problemsOf(draft: EntryDraft, creating: boolean): Set<Problem> {
  const total = parseMoney(draft.totalAmount);
  const problems = new Set<Problem>();
  // While creating, the fan step looks after the name.
  if (!creating && !cleanFanName(draft.fanName)) problems.add('fanName');
  if (creating && !draft.description.trim()) problems.add('description');
  if (creating ? !(total > 0) : Number.isNaN(total)) problems.add('totalAmount');
  if (Number.isNaN(parseMoney(draft.amountPaid)) && !(creating && !draft.amountPaid.trim())) problems.add('amountPaid');
  return problems;
}

export const unpaidOf = (entry: CampaignEntry) => Math.max(0, entry.totalAmount - entry.amountPaid);
export const sumUnpaid = (entries: CampaignEntry[]) => entries.reduce((sum, e) => sum + unpaidOf(e), 0);
/** The two archive mechanisms (campaign-tracking.md). On a custom request `isArchived` only means dismissed. */
export const isEntryArchived = (entry: CampaignEntry) =>
  ((CAMPAIGN_TYPES as readonly string[]).includes(entry.type) ? entry.isArchived : entry.status === 'Archived');

/** What an entry is called: a custom request by its code, a campaign by its fan. */
export const titleOf = (entry: CampaignEntry) => entry.CR || entry.fanName;
export const typeLabel = (type: CRType) => TYPE_LABELS[type];
/** A request's code, with its type when it is not an ordinary custom request. */
export const codeOf = (entry: CampaignEntry) => (entry.type === 'CR' ? entry.CR : `${entry.CR} · ${typeLabel(entry.type)}`);

/** Whole dollars without their cents, so a narrow table holds both figures. */
const short = (amount: number) => formatAmount(amount).replace(/\.00$/, '');
export const paidOf = (entry: CampaignEntry) => `${short(entry.amountPaid)} of ${short(entry.totalAmount)}`;

export const PRIORITY_OPTIONS = [
  { value: 'none', label: 'No priority' }, { value: 'Low', label: 'Low' }, { value: 'Medium', label: 'Medium' }, { value: 'High', label: 'High' },
];
export const toPriority = (value: string) => (value === 'none' ? '' : value) as EntryDraft['priority'];

export const STATUS_CHIP: Record<CRStatus, 'warning' | 'danger' | 'accent' | 'success' | 'default'> = {
  'Awaiting Approval': 'warning',
  Rejected: 'danger',
  'In Progress': 'accent',
  Completed: 'success',
  Archived: 'default',
};
