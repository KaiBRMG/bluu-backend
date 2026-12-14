import type { Timestamp } from '@/types/firestore';
import type { AccountPlatform } from './creators/accountPlatform';

export type CRStatus = 'Awaiting Approval' | 'In Progress' | 'Rejected' | 'Completed' | 'Archived';
export type CRType = 'CR' | 'Call' | 'Item' | 'BFE' | 'Hubby' | 'VIP';
export type CRPriority = 'Low' | 'Medium' | 'High';
export type CallType = 'Clean Video' | 'Clean Voice' | 'NSFW Video' | 'NSFW Voice';

// The three campaign-only types (no approval workflow, no CR code)
export const CAMPAIGN_TYPES = ['BFE', 'Hubby', 'VIP'] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];

export interface CampaignEntry {
  id: string;
  CR: string;
  creatorID: string;
  type: CRType;
  status: CRStatus;
  priority?: CRPriority | null;
  fanName: string;
  profileLink: string;
  description: string;
  length?: string;
  totalAmount: number;
  amountPaid: number;
  address?: string;
  socialUsername?: string;
  socialPlatform?: string;
  callType?: CallType;
  dueDate?: string | null;
  dueDateTimezone?: string | null;
  managerComment?: string;
  createdBy: string;
  lastEditedBy: string;
  createdTime: string;
  lastEditedTime: string;
  isArchived: boolean;
  /**
   * The fan-registry key (`lib/fans/fanIdentity.ts`), derived from
   * `profileLink` on the server, on the entry's account platform. `null` for a
   * link that is not a profile on a platform the fan base knows.
   */
  fanKey?: string | null;
  /**
   * The account this entry is for: `creatorID` itself, or one of its
   * sub-accounts ("Cole (Fansly)"). `creatorID` stays the parent either way.
   * Absent on entries created before accounts were chosen (2026-12-14) —
   * those are the parent's.
   */
  accountId?: string | null;
  /** That account's platform, stamped by the server at create. Absent on legacy entries. */
  accountPlatform?: AccountPlatform | null;
  /** Stamped when a custom request is archived — archiving zeroes the balance. */
  originalTotalAmount?: number | null;
  /** Stamped when a campaign is archived — archiving marks it paid in full. */
  originalAmountPaid?: number | null;
}

export interface CampaignEntryFirestore extends Omit<CampaignEntry, 'id' | 'createdTime' | 'lastEditedTime' | 'dueDate'> {
  createdTime: Timestamp;
  lastEditedTime: Timestamp;
  dueDate?: string | null;
  dueDateTimezone?: string | null;
}

export const STATUS_COLORS: Record<CRStatus, string> = {
  'Awaiting Approval': 'text-orange-400 bg-orange-500/10',
  'Rejected': 'text-red-400 bg-red-500/10',
  'In Progress': 'text-blue-400 bg-blue-500/10',
  'Completed': 'text-green-400 bg-green-500/10',
  'Archived': 'text-zinc-400 bg-zinc-500/10',
};

export const STATUS_DOT: Record<CRStatus, string> = {
  'Awaiting Approval': 'bg-orange-400',
  'Rejected': 'bg-red-400',
  'In Progress': 'bg-blue-400',
  'Completed': 'bg-green-400',
  'Archived': 'bg-zinc-400',
};

/**
 * The same semantic hues as raw hexes, for the places a Tailwind class cannot
 * reach: an SVG `stroke`/`fill` attribute, a canvas, a chart library prop.
 *
 * These are the `-400` steps `STATUS_COLORS` and `STATUS_DOT` name — one source,
 * three spellings, so a palette change lands everywhere at once. Reach for a
 * class first; this map exists so nobody re-types `#4ade80` into a component
 * (DESIGN.md §2, The Semantic-Only Rule: import them, never re-map inline).
 */
export const STATUS_HEX = {
  green: '#4ade80',
  blue: '#60a5fa',
  orange: '#fb923c',
  yellow: '#facc15',
  red: '#f87171',
  zinc: '#a1a1aa',
} as const;

export const STATUS_SORT: Record<CRStatus, number> = {
  'Rejected': 0,
  'Awaiting Approval': 1,
  'In Progress': 2,
  'Completed': 3,
  'Archived': 4,
};

export const PRIORITY_COLORS: Record<CRPriority, string> = {
  'High': 'text-red-400 bg-red-500/10',
  'Medium': 'text-yellow-400 bg-yellow-500/10',
  'Low': 'text-zinc-400 bg-zinc-500/10',
};

export function formatCR(n: number): string {
  return `CR${String(n).padStart(4, '0')}`;
}

export function truncate(text: string, limit = 80): string {
  if (text.length <= limit) return text;
  return text.slice(0, limit) + '…';
}

export function formatAmount(n: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

export const PRIORITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };

export function sortByStatus(entries: CampaignEntry[]): CampaignEntry[] {
  return [...entries].sort((a, b) => STATUS_SORT[a.status] - STATUS_SORT[b.status]);
}

export function sortByPriority(entries: CampaignEntry[]): CampaignEntry[] {
  return [...entries].sort((a, b) => {
    const pa = a.priority ? (PRIORITY_RANK[a.priority] ?? 3) : 3;
    const pb = b.priority ? (PRIORITY_RANK[b.priority] ?? 3) : 3;
    if (pa !== pb) return pa - pb;
    if (!a.dueDate && !b.dueDate) return 0;
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
  });
}

/** Format a UTC ISO timestamp for display in the given IANA timezone. */
export function formatInTimezone(isoString: string | null | undefined, timezone: string | null | undefined): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    timeZone: timezone || undefined,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Format a dueDate string ("YYYY-MM-DD" or "YYYY-MM-DDTHH:MM") — no timezone conversion, just pretty-print. */
export function formatDueDate(dueDate: string | null | undefined): string {
  if (!dueDate) return '—';
  const [datePart, timePart] = dueDate.split('T');
  if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return dueDate;
  const [y, m, d] = datePart.split('-').map(Number);
  const dateStr = new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  if (timePart) return `${dateStr} at ${timePart.substring(0, 5)}`;
  return dateStr;
}

function _buildTimezoneList(): { label: string; value: string }[] {
  try {
    const now = new Date();
    return Intl.supportedValuesOf('timeZone').map(tz => {
      let offset = '';
      try {
        const parts = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(now);
        offset = parts.find(p => p.type === 'timeZoneName')?.value ?? '';
      } catch {
        // leave offset blank
      }
      const label = offset ? `${tz.replace(/_/g, ' ')} (${offset})` : tz.replace(/_/g, ' ');
      return { value: tz, label };
    });
  } catch {
    return [
      { label: 'UTC', value: 'UTC' },
      { label: 'Eastern Time (America/New_York)', value: 'America/New_York' },
      { label: 'Central Time (America/Chicago)', value: 'America/Chicago' },
      { label: 'Mountain Time (America/Denver)', value: 'America/Denver' },
      { label: 'Pacific Time (America/Los_Angeles)', value: 'America/Los_Angeles' },
      { label: 'London (Europe/London)', value: 'Europe/London' },
      { label: 'Paris (Europe/Paris)', value: 'Europe/Paris' },
      { label: 'Tokyo (Asia/Tokyo)', value: 'Asia/Tokyo' },
      { label: 'Sydney (Australia/Sydney)', value: 'Australia/Sydney' },
    ];
  }
}

export const COMMON_TIMEZONES = _buildTimezoneList();

export interface Creator {
  /**
   * The assignable account id. A creator's own is their auth uid; a sub-account's
   * is a Firestore auto-id. The two spaces are disjoint, which is what lets
   * `shifts.creatorIds` hold either kind with no discriminator.
   */
  creatorID: string;
  stageName: string;
  defaultTimezone?: string;
  /** The 256px Storage object. Fallback only — prefer `photoThumb` for rendering. */
  photoURL?: string | null;
  /** 64px WebP `data:` URI, inlined so an avatar costs no HTTP request. */
  photoThumb?: string | null;
  /**
   * True for a creator's secondary account — "Cole (Fansly)".
   *
   * **Display only.** A sub-account is a peer of its parent for assignment and
   * pay: each counts as one account toward the agent who holds it, and nothing
   * in the salary engine reads this flag. It exists so a picker can group them
   * and a roster can say which creator an account belongs to.
   */
  isSubAccount?: boolean;
  /** The owning creator's id. Null/absent on a creator itself. */
  parentCreatorId?: string | null;
  /** The owning creator's name, for grouped display. */
  parentStageName?: string | null;
  /**
   * Archived (for a sub-account: it or its parent). Only `useCreatorMap` holds
   * these — history must still name them; pickers never offer them, except the
   * sale pickers until the archive month is finalised (`useOpenArchivedCreators`).
   */
  isArchived?: boolean;
  /**
   * An account with no real person behind it, there only so its sales import.
   * Present on OnlyFans Analytics, sales, disputes and shift assignment like any
   * other account (Campaigns included); left out of Custom Requests and Content
   * Planning via `useContentCreators()`. Absent means a real creator.
   */
  isAiCreator?: boolean;
  /**
   * The platform the account is on. Absent on a legacy account (read as
   * OnlyFans — `fanPlatformOf`). Decides whose profile links a custom's fan
   * step takes.
   */
  platform?: AccountPlatform;
}

export const TYPE_LABELS: Record<CRType, string> = {
  CR: 'Custom Request',
  Call: 'Call',
  Item: 'Item',
  BFE: 'BF Experience',
  Hubby: 'Hubby',
  VIP: 'VIP',
};

export function firestoreToEntry(id: string, data: Record<string, unknown>): CampaignEntry {
  // dueDate may be a legacy Firestore Timestamp or a plain "YYYY-MM-DD" string (new format)
  const rawDue = data.dueDate as { toDate?: () => Date } | string | null | undefined;
  const dueDate = !rawDue
    ? null
    : typeof rawDue === 'string'
      ? rawDue
      : typeof rawDue.toDate === 'function'
        ? rawDue.toDate().toISOString().split('T')[0]
        : null;

  return {
    id,
    CR: data.CR as string,
    creatorID: data.creatorID as string,
    type: data.type as CRType,
    status: data.status as CRStatus,
    priority: (data.priority as CampaignEntry['priority']) ?? null,
    fanName: data.fanName as string,
    profileLink: data.profileLink as string,
    description: data.description as string,
    length: data.length as string | undefined,
    totalAmount: data.totalAmount as number,
    amountPaid: data.amountPaid as number,
    address: data.address as string | undefined,
    socialUsername: data.socialUsername as string | undefined,
    socialPlatform: data.socialPlatform as string | undefined,
    callType: data.callType as CallType | undefined,
    dueDate,
    dueDateTimezone: (data.dueDateTimezone as string | null | undefined) ?? null,
    managerComment: data.managerComment as string | undefined,
    createdBy: data.createdBy as string,
    lastEditedBy: data.lastEditedBy as string,
    createdTime: (data.createdTime as { toDate?: () => Date } | null)?.toDate?.()?.toISOString() ?? '',
    lastEditedTime: (data.lastEditedTime as { toDate?: () => Date } | null)?.toDate?.()?.toISOString() ?? '',
    isArchived: data.isArchived as boolean,
    accountId: (data.accountId as string | null | undefined) ?? null,
    accountPlatform: (data.accountPlatform as AccountPlatform | null | undefined) ?? null,
  };
}

