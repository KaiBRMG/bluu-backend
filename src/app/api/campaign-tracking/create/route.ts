import { NextRequest, NextResponse, after } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { getUserById } from '@/lib/services/userService';
import { getOFAMUids } from '@/lib/services/campaignTrackingService';
import { addNotificationToBatch } from '@/lib/middleware/apiHelpers';
import { notifications } from '@/lib/notificationContent';
import { sendTelegramNotification } from '@/lib/services/telegramService';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { CRType, CallType } from '@/lib/campaignTracking';
import { formatCR, CAMPAIGN_TYPES } from '@/lib/campaignTracking';
import { cleanFanName } from '@/lib/fans/fanIdentity';
import { FanLinkMismatchError, refreshFanCustomsQuietly, resolveFanKeyForLink } from '@/lib/services/fanRegistryService';
import { resolveCustomAccount } from '@/lib/services/creatorAccountService';
import type { AccountPlatform } from '@/lib/creators/accountPlatform';

/**
 * The account an entry is raised on, and the fan its link names on that
 * account's platform. `creatorID` stays the parent creator; `accountId` (the
 * creator itself or one of its live sub-accounts) rides alongside.
 *
 * **No `accountId`** is a renderer from before accounts were chosen (rule 9c):
 * the entry keeps the legacy shape (no account fields) and the link keys by
 * its own host, exactly as it always did.
 */
async function accountAndFan(
  creatorID: string,
  creatorPlatform: AccountPlatform | undefined,
  rawAccountId: unknown,
  profileLink: string | undefined,
): Promise<{ ok: true; fanKey: string | null; fields: Record<string, unknown> } | { ok: false; error: string }> {
  if (rawAccountId === undefined || rawAccountId === null || rawAccountId === '') {
    return { ok: true, fanKey: await resolveFanKeyForLink(profileLink), fields: {} };
  }
  if (typeof rawAccountId !== 'string') return { ok: false, error: 'Invalid account.' };
  const account = await resolveCustomAccount(creatorID, creatorPlatform, rawAccountId);
  if (!account.ok) return account;
  try {
    const fanKey = await resolveFanKeyForLink(profileLink, account.platform);
    return { ok: true, fanKey, fields: { accountId: account.accountId, accountPlatform: account.platform } };
  } catch (err) {
    if (err instanceof FanLinkMismatchError) return { ok: false, error: err.message };
    throw err;
  }
}

export const POST = withAuth(async (request: NextRequest, token: DecodedIdToken) => {
  try {
    const caller = await getUserById(token.uid);
    const body = await request.json();
    const { creatorID, type } = body as { creatorID: string; type: CRType };

    if (!creatorID || !type) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // ── Campaign types (BFE / Hubby / VIP): no approval workflow, no CR code ──
    if ((CAMPAIGN_TYPES as readonly string[]).includes(type)) {
      const canCreate = caller?.permittedPageIds?.includes('ca-campaigns') ||
                        caller?.permittedPageIds?.includes('ca-custom-requests');
      if (!canCreate) return NextResponse.json({ error: 'Access denied' }, { status: 403 });

      const { fanName, profileLink, description, totalAmount, amountPaid, length } = body as {
        fanName: string;
        profileLink?: string;
        description?: string;
        totalAmount: number;
        amountPaid?: number;
        length?: string;
      };

      if (!cleanFanName(fanName) || !profileLink || !description || !(Number(totalAmount) > 0)) {
        return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
      }

      const creatorSnap = await adminDb.collection('creators').doc(creatorID).get();
      if (!creatorSnap.exists) return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
      // AI creators ARE allowed here: a campaign is chat-agent-side fan tracking
      // (no creator fulfils it), unlike a custom request, refused below.
      const resolved = await accountAndFan(creatorID, creatorSnap.get('platform'), body.accountId, profileLink);
      if (!resolved.ok) return NextResponse.json({ error: resolved.error }, { status: 400 });
      const { fanKey } = resolved;

      const entryRef = adminDb.collection('campaign-tracking').doc();
      const entryData: Record<string, unknown> = {
        creatorID,
        type,
        fanName: cleanFanName(fanName),
        profileLink: profileLink ?? '',
        fanKey,
        ...resolved.fields,
        description: description ?? '',
        totalAmount: Number(totalAmount),
        amountPaid: Number(amountPaid ?? 0),
        isArchived: false,
        status: 'In Progress', // sentinel — not surfaced on the campaigns page
        createdBy: token.uid,
        lastEditedBy: token.uid,
        createdTime: FieldValue.serverTimestamp(),
        lastEditedTime: FieldValue.serverTimestamp(),
      };

      // BFE has a length field
      if (type === 'BFE') entryData.length = length ?? '';

      await entryRef.set(entryData);
      // Join the fan base after the response — it never fails the create.
      after(() => refreshFanCustomsQuietly([fanKey], 'campaign-tracking/create'));
      return NextResponse.json({ success: true, id: entryRef.id });
    }

    // ── Standard types (CR / Call / Item): approval workflow + CR code ──────────
    if (!caller?.permittedPageIds?.includes('ca-custom-requests')) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const {
      fanName,
      profileLink,
      description,
      length,
      totalAmount,
      amountPaid,
      address,
      socialUsername,
      socialPlatform,
      callType,
      dueDate,
      dueDateTimezone,
    } = body as {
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
    };

    if (!cleanFanName(fanName) || !profileLink || !description || !(Number(totalAmount) > 0)) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const creatorRef = adminDb.collection('creators').doc(creatorID);
    const entryRef = adminDb.collection('campaign-tracking').doc();

    // The account (and its platform) before the transaction: the fan key needs
    // it, and the CR counter below is the only thing that must be atomic. Only
    // read when an account was chosen — a legacy renderer costs nothing extra.
    let creatorPlatform: AccountPlatform | undefined;
    if (body.accountId) {
      const pre = await creatorRef.get();
      if (!pre.exists) return NextResponse.json({ error: 'Creator not found' }, { status: 404 });
      creatorPlatform = pre.get('platform');
    }
    const resolved = await accountAndFan(creatorID, creatorPlatform, body.accountId, profileLink);
    if (!resolved.ok) return NextResponse.json({ error: resolved.error }, { status: 400 });
    const { fanKey } = resolved;

    const result = await adminDb.runTransaction(async (tx) => {
      const creatorSnap = await tx.get(creatorRef);
      if (!creatorSnap.exists) throw new Error('Creator not found');
      if (creatorSnap.get('isAiCreator') === true) throw new Error('AI creators do not take custom requests');

      const creatorData = creatorSnap.data()!;
      const nextNum = (creatorData.lastCRID ?? 0) + 1;
      const cr = formatCR(nextNum);
      const stageName = (creatorData.stageName as string | undefined) ?? creatorID;

      const entryData: Record<string, unknown> = {
        CR: cr,
        creatorID,
        type,
        status: 'Awaiting Approval',
        priority: null,
        fanName: cleanFanName(fanName),
        profileLink,
        fanKey,
        ...resolved.fields,
        description,
        totalAmount: Number(totalAmount),
        amountPaid: Number(amountPaid ?? 0),
        managerComment: '',
        isArchived: false,
        createdBy: token.uid,
        lastEditedBy: token.uid,
        createdTime: FieldValue.serverTimestamp(),
        lastEditedTime: FieldValue.serverTimestamp(),
      };

      // dueDate stored as plain "YYYY-MM-DD" string (no Timestamp conversion)
      entryData.dueDate = dueDate || null;
      entryData.dueDateTimezone = dueDateTimezone || null;

      if (type === 'CR') {
        entryData.length = length ?? '';
      } else if (type === 'Call') {
        entryData.length = length ?? '';
        entryData.callType = callType ?? '';
        entryData.socialUsername = socialUsername ?? '';
        entryData.socialPlatform = socialPlatform ?? '';
      } else if (type === 'Item') {
        entryData.address = address ?? '';
      }

      tx.update(creatorRef, { lastCRID: nextNum });
      tx.set(entryRef, entryData);

      return { id: entryRef.id, CR: cr, stageName };
    });

    after(() => refreshFanCustomsQuietly([fanKey], 'campaign-tracking/create'));

    // Notify OFAM
    const ofamUids = await getOFAMUids();
    if (ofamUids.length > 0) {
      const content = notifications.crCreated(caller.displayName ?? token.uid, result.stageName);
      const notifBatch = adminDb.batch();
      for (const uid of ofamUids) {
        addNotificationToBatch(notifBatch, uid, content);
      }
      await notifBatch.commit();
      await sendTelegramNotification(ofamUids, content);
    }

    return NextResponse.json({ success: true, id: result.id, CR: result.CR });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'AI creators do not take custom requests') {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('[POST /api/campaign-tracking/create]', error);
    return NextResponse.json({ error: 'Failed to create entry' }, { status: 500 });
  }
});
