import 'server-only';
import { randomBytes } from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { isAccessBlocked } from '@/lib/userAccess';
import { FieldValue } from 'firebase-admin/firestore';
import { summariseChange } from '@/lib/promptDiff';
import { htmlToPlainText, sanitizePromptHtml } from '@/lib/promptHtml';
import {
  buildPromptViewer,
  isValidAccessKey,
  resolveRole,
  visibleAccess,
  type PromptViewer,
} from '@/lib/promptAccess';
import { getUserById } from '@/lib/services/userService';
import {
  deleteImage,
  ingestImageUpload,
  publicImageUrl,
  readStoredImage,
  withImageUrls,
} from '@/lib/services/libraryImageService';
import { PROMPT_LIBRARIES, promptLibraryFrom, type PromptLibraryDef, type PromptLibraryId } from '@/lib/promptLibraries';
import {
  EMPTY_TAXONOMY,
  isValidModelId,
  mergeModels,
  MAX_EDIT_NOTE_LENGTH,
  MAX_MODELS_PER_PROMPT,
  type ChangeStat,
  type LlmType,
  EMPTY_ACCESS,
  type PromptAccess,
  type PromptAccessChange,
  type PromptGrant,
  type PromptRole,
  type PromptCreateInput,
  type PromptDocument,
  type PromptMetaInput,
  type PromptModel,
  type PromptTaxonomy,
  type PromptVersion,
  type SharedPrompt,
  type StoredPromptImage,
} from '@/types/promptLibrary';

// Every function below that touches a library takes its definition first: the
// Prompt Library and the Visual Caption Library share this file, not their data.
const VERSIONS_SUBCOLLECTION = 'versions';
const TAXONOMY_DOC = 'taxonomy';

/**
 * Server-only reverse index: doc id = share token, body = `{ promptId, library, createdBy }`.
 * One index for every library, so `/p/{token}` stays a single get. `library` is
 * absent on links made before there were two (→ the Prompt Library).
 *
 * A separate collection rather than a `where('share.id','==',…)` query on the
 * library, for the same reason `auth-emails` exists: the public page resolves a
 * link on every render, and that must be one O(1) doc get, never a query.
 */
const SHARES_COLLECTION = 'prompt-shares';

type HeadRef = FirebaseFirestore.DocumentReference;

function promptRef(lib: PromptLibraryDef, id: string): HeadRef {
  return adminDb.collection(lib.collections.prompts).doc(id);
}

function taxonomyRef(lib: PromptLibraryDef): HeadRef {
  return adminDb.collection(lib.collections.meta).doc(TAXONOMY_DOC);
}

/**
 * One doc per person, `{ promptIds }`, oldest star first. Its own collection and
 * not a field on `users/{uid}`: that doc is streamed to every open renderer, so
 * each star would re-render the whole app.
 */
function favouritesRef(lib: PromptLibraryDef, uid: string): HeadRef {
  return adminDb.collection(lib.collections.favourites).doc(uid);
}

/** Firestore caps a document at 1MiB; this leaves generous room for metadata. */
export const MAX_TEXT_LENGTH = 100_000;
const MAX_TITLE_LENGTH = 160;
const MAX_LABEL_LENGTH = 48;
const MAX_TAGS_PER_PROMPT = 20;
const MAX_CATEGORIES = 200;
const MAX_TAGS = 500;
const MAX_MODELS = 100;

/** A prompt as this file holds it: its image has no URLs until `projectPrompt` signs them. */
export type InternalPrompt = Omit<PromptDocument, 'image'> & { image: StoredPromptImage | null };

export interface PromptLibrarySnapshot {
  prompts: PromptDocument[];
  taxonomy: PromptTaxonomy;
}

interface InternalSnapshot {
  prompts: InternalPrompt[];
  taxonomy: PromptTaxonomy;
}

// One in-process cache per library. Every read path (list, search,
// detail) is served from the same snapshot, so a page load costs at most one
// collection read per 60s across all users on this instance. Busted by every
// write path below.
const CACHE_TTL_MS = 60_000;
const cache = new Map<PromptLibraryId, { data: InternalSnapshot; expiresAt: number }>();

function invalidateLibrary(lib: PromptLibraryDef): void {
  cache.delete(lib.id);
}

// ─── Normalisation ───────────────────────────────────────────────────────────

function clampText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function cleanLabel(v: unknown): string {
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_LABEL_LENGTH) : '';
}

/** Dedupes case-insensitively while preserving the first spelling seen. */
function dedupeLabels(values: unknown, max: number): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const label = cleanLabel(raw);
    if (!label) continue;
    const k = label.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(label);
    if (out.length >= max) break;
  }
  return out;
}

/** Model ids, deduped and validated. Unknown-but-well-formed ids are kept —
 *  the managed list can lose an entry without orphaning the prompts on it. */
function cleanModelIds(values: unknown): LlmType[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  for (const raw of values) {
    if (!isValidModelId(raw) || seen.has(raw)) continue;
    seen.add(raw);
    if (seen.size >= MAX_MODELS_PER_PROMPT) break;
  }
  return Array.from(seen);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function readChange(d: any): ChangeStat | null {
  if (!d || typeof d !== 'object') return null;
  const kind = d.kind;
  if (!['initial', 'tweak', 'edit', 'rewrite'].includes(kind)) return null;
  return {
    added: Number(d.added) || 0,
    removed: Number(d.removed) || 0,
    ratio: Number(d.ratio) || 0,
    region: ['none', 'start', 'middle', 'end', 'throughout'].includes(d.region) ? d.region : 'none',
    kind,
  };
}

function readModels(v: any): PromptModel[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: PromptModel[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id.toLowerCase() : '';
    if (!isValidModelId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: cleanLabel(raw.name) || id,
      logo: null,
      addedAt: Number(raw.addedAt) || 1,
      builtin: false,
    });
    if (out.length >= MAX_MODELS) break;
  }
  return out;
}

/**
 * Reads the model list off a head document.
 *
 * `llmTypes` is the current field. Documents written before multi-model support
 * only have the singular `llmType`, so it is the fallback — no migration, no
 * backfill, and a prompt written by an older client still reads correctly.
 */
function readLlmTypes(d: any): LlmType[] {
  const many = cleanModelIds(d?.llmTypes);
  if (many.length > 0) return many;
  return isValidModelId(d?.llmType) ? [d.llmType] : [];
}

function readGrants(v: any): Record<string, PromptGrant> {
  const out: Record<string, PromptGrant> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [key, raw] of Object.entries<any>(v)) {
    if (!isValidAccessKey(key) || !raw || typeof raw !== 'object') continue;
    if (raw.role !== 'view' && raw.role !== 'edit') continue;
    out[key] = {
      role: raw.role,
      grantedBy: typeof raw.grantedBy === 'string' ? raw.grantedBy : '',
      grantedAt: typeof raw.grantedAt === 'string' ? raw.grantedAt : new Date(0).toISOString(),
    };
  }
  return out;
}

/** A prompt with no `access` field has no grants — admins only. No migration. */
function readAccess(d: any): PromptAccess {
  return { users: readGrants(d?.access?.users), groups: readGrants(d?.access?.groups) };
}

function mapPrompt(doc: FirebaseFirestore.QueryDocumentSnapshot): InternalPrompt {
  const d = doc.data() ?? {};
  const created = typeof d.createdTime === 'string' ? d.createdTime : new Date(0).toISOString();
  const version = Number(d.version) || 1;
  const llmTypes = readLlmTypes(d);
  return {
    id: doc.id,
    // A stored empty list is a library without models; only a missing one is defaulted.
    llmTypes: llmTypes.length > 0 || Array.isArray(d.llmTypes) ? llmTypes : ['chatgpt'],
    category: typeof d.category === 'string' ? d.category : '',
    title: typeof d.title === 'string' ? d.title : '',
    tags: dedupeLabels(d.tags, MAX_TAGS_PER_PROMPT),
    text: typeof d.text === 'string' ? d.text : '',
    textHtml: sanitizePromptHtml(d.textHtml) || null,
    version,
    versionCount: Number(d.versionCount) || version,
    basedOn: typeof d.basedOn === 'number' ? d.basedOn : null,
    change: readChange(d.change),
    editNote: clampText(d.editNote, MAX_EDIT_NOTE_LENGTH),
    image: readStoredImage(d.image),
    isArchived: d.isArchived === true,
    shareId: isValidShareId(d.share?.id) ? d.share.id : null,
    // Internal defaults: the cached snapshot is shared between callers, so the
    // per-caller fields are only ever set by `projectPrompt`.
    access: readAccess(d),
    myRole: 'edit',
    viaAdmin: false,
    createdTime: created,
    createdBy: typeof d.createdBy === 'string' ? d.createdBy : '',
    lastUpdatedTime: typeof d.lastUpdatedTime === 'string' ? d.lastUpdatedTime : created,
    lastUpdatedBy: typeof d.lastUpdatedBy === 'string' ? d.lastUpdatedBy : '',
  };
}

function mapVersion(doc: FirebaseFirestore.QueryDocumentSnapshot): PromptVersion {
  const d = doc.data() ?? {};
  return {
    version: Number(d.version) || Number(doc.id) || 1,
    text: typeof d.text === 'string' ? d.text : '',
    textHtml: sanitizePromptHtml(d.textHtml) || null,
    basedOn: typeof d.basedOn === 'number' ? d.basedOn : null,
    change: readChange(d.change),
    editNote: clampText(d.editNote, MAX_EDIT_NOTE_LENGTH),
    createdTime: typeof d.createdTime === 'string' ? d.createdTime : new Date(0).toISOString(),
    createdBy: typeof d.createdBy === 'string' ? d.createdBy : '',
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Resolves a submitted body into the pair that gets stored.
 *
 * When rich markup is supplied the plain text is DERIVED from it rather than
 * taken from the client, so `text` — which copy, search and diff all rely on —
 * can never disagree with what is rendered.
 */
function resolveBody(rawText: unknown, rawHtml: unknown): { text: string; textHtml: string | null } {
  const html = sanitizePromptHtml(rawHtml);
  if (html) {
    const derived = htmlToPlainText(html).slice(0, MAX_TEXT_LENGTH);
    return { text: derived, textHtml: html };
  }
  return { text: clampText(rawText, MAX_TEXT_LENGTH), textHtml: null };
}

// ─── Reads ───────────────────────────────────────────────────────────────────

/**
 * The library head docs plus the managed taxonomy. Sorted newest-updated first
 * in memory rather than by an `orderBy`, so no composite index is needed.
 */
async function getPromptLibrary(lib: PromptLibraryDef): Promise<InternalSnapshot> {
  const hit = cache.get(lib.id);
  if (hit && Date.now() < hit.expiresAt) return hit.data;

  const [promptsSnap, taxonomySnap] = await Promise.all([
    adminDb.collection(lib.collections.prompts).get(),
    taxonomyRef(lib).get(),
  ]);

  const prompts = promptsSnap.docs.map(mapPrompt);
  prompts.sort(
    (a, b) => new Date(b.lastUpdatedTime).getTime() - new Date(a.lastUpdatedTime).getTime()
  );

  const data = { prompts, taxonomy: readTaxonomyDoc(lib, taxonomySnap) };
  cache.set(lib.id, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}

// ─── Access ──────────────────────────────────────────────────────────────────

/** The caller's access identity. One cached user read serves it. */
export async function getPromptViewer(uid: string, hasAdminClaim: boolean): Promise<PromptViewer> {
  const user = await getUserById(uid);
  const groups: string[] = Array.isArray(user?.groups)
    ? user.groups.filter((g: unknown): g is string => typeof g === 'string')
    : [];
  return buildPromptViewer(uid, groups, hasAdminClaim);
}

/**
 * Per-caller view of a prompt, or `null` when it does not exist for them.
 *
 * Viewers get no `access` map: who else holds a grant is not theirs to know.
 *
 * The only way a prompt leaves this file for a signed-in client, and so the one
 * place its image is given URLs.
 */
export async function projectPrompt(p: InternalPrompt, viewer: PromptViewer): Promise<PromptDocument | null> {
  const resolved = resolveRole(p.access ?? EMPTY_ACCESS, viewer);
  if (!resolved) return null;
  return {
    ...p,
    image: p.image ? await withImageUrls(p.image) : null,
    access: p.access ? visibleAccess(p.access, resolved.role) : null,
    myRole: resolved.role,
    viaAdmin: resolved.viaAdmin,
  };
}

/**
 * The library as one caller may see it. The 60s cache stays global and is
 * filtered per call — an admin receives every prompt, those outside their
 * grants flagged `viaAdmin` so the UI can say why they can see it.
 */
export async function getPromptLibraryFor(
  lib: PromptLibraryDef,
  viewer: PromptViewer
): Promise<PromptLibrarySnapshot> {
  const { prompts, taxonomy } = await getPromptLibrary(lib);
  const projected = await Promise.all(prompts.map(p => projectPrompt(p, viewer)));
  return { prompts: projected.filter(p => p !== null), taxonomy };
}

/**
 * The caller's role on one prompt, read FRESH from Firestore. Writes use this
 * rather than the 60s snapshot so a revoked editor cannot keep writing for up to
 * a minute. `'missing'` covers both "no such prompt" and "not yours" — the
 * caller must answer both with the same 404.
 */
export async function getPromptRole(
  lib: PromptLibraryDef,
  id: string,
  viewer: PromptViewer
): Promise<PromptRole | 'missing'> {
  const snap = await promptRef(lib, id).get();
  if (!snap.exists) return 'missing';
  const resolved = resolveRole(readAccess(snap.data()), viewer);
  return resolved ? resolved.role : 'missing';
}

export type AccessUpdateResult =
  | { ok: true; access: PromptAccess }
  | { ok: false; status: 400 | 404; error: string };

/**
 * Applies a DELTA to a prompt's grants inside a transaction, so two editors
 * sharing at once merge instead of overwriting each other.
 *
 * Only active, unarchived employees and real groups may be granted — a creator
 * or training-candidate id is never a valid grantee.
 */
export async function updatePromptAccess(
  lib: PromptLibraryDef,
  id: string,
  change: PromptAccessChange,
  uid: string
): Promise<AccessUpdateResult> {
  const sets = change.set ?? [];
  const removes = change.remove ?? [];

  const userIds = Array.from(new Set(sets.filter(g => g.kind === 'user').map(g => g.id)));
  const groupIds = Array.from(new Set(sets.filter(g => g.kind === 'group').map(g => g.id)));

  // Only the ids being granted are read, only the fields that matter, and the
  // two lookups run together — this also runs on every Undo.
  const [userSnaps, groupSnaps] = await Promise.all([
    userIds.length > 0
      ? adminDb.getAll(...userIds.map(u => adminDb.collection('users').doc(u)), {
          fieldMask: ['isActive', 'isArchived', 'accessExpiresAt'],
        })
      : [],
    groupIds.length > 0
      ? adminDb.getAll(...groupIds.map(g => adminDb.collection('groups').doc(g)), { fieldMask: ['id'] })
      : [],
  ]);
  const badUser = userSnaps.some(sn => !sn.exists || isAccessBlocked(sn.data()));
  if (badUser) return { ok: false, status: 400, error: 'One of those people cannot be given access' };
  if (groupSnaps.some(sn => !sn.exists)) return { ok: false, status: 400, error: 'Unknown group' };

  const headRef = promptRef(lib, id);
  const result = await adminDb.runTransaction(async tx => {
    const snap = await tx.get(headRef);
    if (!snap.exists) return null;

    const access = readAccess(snap.data());
    const now = new Date().toISOString();

    for (const g of sets) {
      const bucket = g.kind === 'user' ? access.users : access.groups;
      const existing = bucket[g.id];
      // Re-granting the same role keeps the original "added by" record.
      bucket[g.id] =
        existing && existing.role === g.role
          ? existing
          : { role: g.role, grantedBy: existing?.grantedBy || uid, grantedAt: existing?.grantedAt || now };
    }
    for (const r of removes) {
      delete (r.kind === 'user' ? access.users : access.groups)[r.id];
    }

    tx.update(headRef, { access, updatedAt: FieldValue.serverTimestamp() });
    return access;
  });

  if (!result) return { ok: false, status: 404, error: 'Prompt not found' };
  invalidateLibrary(lib);
  return { ok: true, access: result };
}

/** Full version history for one prompt, newest first. Never cached in-process —
 *  it is only fetched when a detail card opens, and the client caches it.
 *  Authorisation is the CALLER's job (`guardPrompt`); this does not check. */
export async function getPromptVersions(lib: PromptLibraryDef, id: string): Promise<PromptVersion[]> {
  // No head read: every caller has already passed `guardPrompt`, which read the
  // head fresh and proved the prompt exists and is visible to them.
  const snap = await promptRef(lib, id).collection(VERSIONS_SUBCOLLECTION).get();
  return snap.docs.map(mapVersion).sort((a, b) => b.version - a.version);
}

// ─── Writes ──────────────────────────────────────────────────────────────────

export async function createPrompt(
  lib: PromptLibraryDef,
  input: Partial<PromptCreateInput>,
  uid: string
): Promise<InternalPrompt> {
  const now = new Date().toISOString();
  const chosen = cleanModelIds(input.llmTypes);
  const llmTypes = !lib.hasModels ? [] : chosen.length > 0 ? chosen : ['chatgpt'];
  const { text, textHtml } = resolveBody(input.text, input.textHtml);
  const change: ChangeStat = { added: 0, removed: 0, ratio: 0, region: 'none', kind: 'initial' };

  const image = lib.hasImages ? await ingestImageUpload(uid, input.imageUploadId) : null;

  // `shareId` is deliberately absent: it is the READ shape of the stored `share`
  // map, which only ensurePromptShare writes. An unshared prompt carries no
  // sharing field at all.
  const doc: Omit<InternalPrompt, 'id' | 'shareId' | 'access' | 'myRole' | 'viaAdmin'> = {
    llmTypes,
    category: cleanLabel(input.category),
    title: clampText(input.title, MAX_TITLE_LENGTH).trim(),
    tags: dedupeLabels(input.tags, MAX_TAGS_PER_PROMPT),
    text,
    textHtml,
    version: 1,
    versionCount: 1,
    basedOn: null,
    change,
    editNote: '',
    image,
    isArchived: false,
    createdTime: now,
    createdBy: uid,
    lastUpdatedTime: now,
    lastUpdatedBy: uid,
  };

  // The organisation owns every prompt; its creator is simply the first editor.
  const access: PromptAccess = {
    users: { [uid]: { role: 'edit', grantedBy: uid, grantedAt: now } },
    groups: {},
  };

  const ref = adminDb.collection(lib.collections.prompts).doc();
  const batch = adminDb.batch();
  batch.set(ref, {
    ...doc,
    access,
    // Still written singular so a renderer running an older bundle — which may
    // be weeks old — keeps resolving this prompt's model (rule 9c).
    ...(lib.hasModels ? { llmType: doc.llmTypes[0] } : {}),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(ref.collection(VERSIONS_SUBCOLLECTION).doc('1'), {
    version: 1,
    text,
    textHtml,
    basedOn: null,
    change,
    editNote: '',
    createdTime: now,
    createdBy: uid,
  });
  await batch.commit();

  // The new labels join the managed taxonomy so they stay offerable even if
  // this prompt is later archived or recategorised.
  await mergeTaxonomy(lib, doc.category ? [doc.category] : [], doc.tags, []);

  invalidateLibrary(lib);
  return { id: ref.id, ...doc, shareId: null, access, myRole: 'edit', viaAdmin: false };
}

export interface AddVersionResult {
  prompt: InternalPrompt;
  version: PromptVersion;
}

/**
 * Saves an edit as a NEW version at the head of the history.
 *
 * `basedOn` is the version the editor was actually looking at — which may be an
 * older one. The diff is computed against that version's text, not against the
 * current head, which is what makes "Edited from v2" truthful when someone
 * reaches back and revises an earlier draft.
 */
export async function addPromptVersion(
  lib: PromptLibraryDef,
  id: string,
  rawText: string,
  rawHtml: string | null | undefined,
  rawEditNote: unknown,
  basedOn: number,
  uid: string
): Promise<AddVersionResult | null | 'unchanged'> {
  const headRef = promptRef(lib, id);
  const baseRef = headRef.collection(VERSIONS_SUBCOLLECTION).doc(String(basedOn));
  const { text, textHtml } = resolveBody(rawText, rawHtml);
  const editNote = clampText(rawEditNote, MAX_EDIT_NOTE_LENGTH).trim();

  const result = await adminDb.runTransaction(async tx => {
    const [headSnap, baseSnap] = await tx.getAll(headRef, baseRef);
    if (!headSnap.exists || !baseSnap.exists) return null;

    const head = mapPrompt(headSnap as FirebaseFirestore.QueryDocumentSnapshot);
    const base = mapVersion(baseSnap as FirebaseFirestore.QueryDocumentSnapshot);
    // Formatting alone is a real change, so the comparison covers both layers.
    if (base.text === text && (base.textHtml ?? '') === (textHtml ?? '')) {
      return 'unchanged' as const;
    }

    const now = new Date().toISOString();
    const nextVersion = head.versionCount + 1;
    const change = summariseChange(base.text, text);

    const version: PromptVersion = {
      version: nextVersion,
      text,
      textHtml,
      basedOn,
      change,
      editNote,
      createdTime: now,
      createdBy: uid,
    };

    tx.set(headRef.collection(VERSIONS_SUBCOLLECTION).doc(String(nextVersion)), version);
    tx.update(headRef, {
      text,
      textHtml,
      version: nextVersion,
      versionCount: nextVersion,
      basedOn,
      change,
      editNote,
      lastUpdatedTime: now,
      lastUpdatedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      prompt: {
        ...head,
        text,
        textHtml,
        version: nextVersion,
        versionCount: nextVersion,
        basedOn,
        change,
        editNote,
        lastUpdatedTime: now,
        lastUpdatedBy: uid,
      },
      version,
    };
  });

  if (result && result !== 'unchanged') invalidateLibrary(lib);
  return result;
}

/**
 * Overwrites an EXISTING version in place, instead of appending a new one.
 *
 * The counterpart to `addPromptVersion`, for the edit that is a correction
 * rather than a revision — a typo, a tightened sentence, a better edit note.
 * Cutting a version for those is how a history becomes unreadable.
 *
 * Three things follow from writing over a version rather than after it:
 *
 * - **The edit note is replaced, not merged.** It is the note FOR this version,
 *   so the last save wins; the client pre-fills the field with the stored note
 *   precisely so an author revises it rather than retyping it.
 * - **`change` is recomputed against the same `basedOn`** the version already
 *   carried, so the stored diff still describes this version's real distance
 *   from its parent.
 * - **The head is only rewritten when the target IS the head.** Correcting an
 *   older version must not resurrect its text as the current one. Either way
 *   `lastUpdatedTime` moves: the prompt was edited, and the board says so.
 */
export async function updatePromptVersion(
  lib: PromptLibraryDef,
  id: string,
  version: number,
  rawText: string,
  rawHtml: string | null | undefined,
  rawEditNote: unknown,
  uid: string
): Promise<AddVersionResult | null | 'unchanged'> {
  const headRef = promptRef(lib, id);
  const targetRef = headRef.collection(VERSIONS_SUBCOLLECTION).doc(String(version));
  const { text, textHtml } = resolveBody(rawText, rawHtml);
  const editNote = clampText(rawEditNote, MAX_EDIT_NOTE_LENGTH).trim();

  const result = await adminDb.runTransaction(async tx => {
    const [headSnap, targetSnap] = await tx.getAll(headRef, targetRef);
    if (!headSnap.exists || !targetSnap.exists) return null;

    const head = mapPrompt(headSnap as FirebaseFirestore.QueryDocumentSnapshot);
    const target = mapVersion(targetSnap as FirebaseFirestore.QueryDocumentSnapshot);

    // Unlike a new version, a note-only edit is a real change here — it is the
    // whole point of being able to save over a version.
    if (
      target.text === text &&
      (target.textHtml ?? '') === (textHtml ?? '') &&
      target.editNote === editNote
    ) {
      return 'unchanged' as const;
    }

    // The parent this version was edited from is unchanged by an overwrite, so
    // the stored diff is re-measured against the same text it always described.
    let change = target.change;
    if (target.basedOn != null) {
      const baseSnap = await tx.get(
        headRef.collection(VERSIONS_SUBCOLLECTION).doc(String(target.basedOn))
      );
      if (baseSnap.exists) {
        change = summariseChange(
          mapVersion(baseSnap as FirebaseFirestore.QueryDocumentSnapshot).text,
          text
        );
      }
    }

    const now = new Date().toISOString();
    const next: PromptVersion = { ...target, text, textHtml, change, editNote };
    const isHead = head.version === version;

    // `createdTime` / `createdBy` are deliberately untouched: this is still the
    // same version, written by whoever first wrote it.
    tx.update(targetRef, { text, textHtml, change, editNote });
    tx.update(headRef, {
      ...(isHead ? { text, textHtml, change, editNote } : {}),
      lastUpdatedTime: now,
      lastUpdatedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      prompt: {
        ...head,
        ...(isHead ? { text, textHtml, change, editNote } : {}),
        lastUpdatedTime: now,
        lastUpdatedBy: uid,
      },
      version: next,
    };
  });

  if (result && result !== 'unchanged') invalidateLibrary(lib);
  return result;
}

/** Title / category / tags / models / archive state. Does not cut a version —
 *  the version history is the history of the prompt TEXT. */
export async function updatePromptMeta(
  lib: PromptLibraryDef,
  id: string,
  input: PromptMetaInput,
  uid: string
): Promise<InternalPrompt | null> {
  const ref = promptRef(lib, id);
  const snap = await ref.get();
  if (!snap.exists) return null;

  const current = mapPrompt(snap as FirebaseFirestore.QueryDocumentSnapshot);
  const now = new Date().toISOString();

  const nextModels = lib.hasModels && input.llmTypes !== undefined ? cleanModelIds(input.llmTypes) : current.llmTypes;

  // Stored before the document names it, so a failure leaves the old image in place.
  const newImage =
    lib.hasImages && input.imageUploadId !== undefined ? await ingestImageUpload(uid, input.imageUploadId) : null;

  const next: InternalPrompt = {
    ...current,
    image: newImage ?? current.image,
    llmTypes: nextModels.length > 0 ? nextModels : current.llmTypes,
    category: input.category !== undefined ? cleanLabel(input.category) : current.category,
    title:
      input.title !== undefined
        ? clampText(input.title, MAX_TITLE_LENGTH).trim() || current.title
        : current.title,
    tags: input.tags !== undefined ? dedupeLabels(input.tags, MAX_TAGS_PER_PROMPT) : current.tags,
    isArchived: input.isArchived !== undefined ? input.isArchived === true : current.isArchived,
    lastUpdatedTime: now,
    lastUpdatedBy: uid,
  };

  await ref.update({
    ...(lib.hasModels ? { llmTypes: next.llmTypes, llmType: next.llmTypes[0] } : {}),
    category: next.category,
    title: next.title,
    tags: next.tags,
    ...(newImage ? { image: newImage } : {}),
    isArchived: next.isArchived,
    lastUpdatedTime: now,
    lastUpdatedBy: uid,
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (newImage) await deleteImage(current.image);

  await mergeTaxonomy(lib, next.category ? [next.category] : [], next.tags, []);
  invalidateLibrary(lib);
  return next;
}

// ─── Favourites ──────────────────────────────────────────────────────────────

/** A person's starred prompt ids. May name prompts they can no longer see: the caller filters. */
export async function getFavouriteIds(lib: PromptLibraryDef, uid: string): Promise<string[]> {
  const ids = (await favouritesRef(lib, uid).get()).data()?.promptIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

/** Stars or unstars one prompt. One write and no read; the route has already checked access. */
export async function setFavourite(
  lib: PromptLibraryDef,
  uid: string,
  promptId: string,
  favourite: boolean
): Promise<void> {
  await favouritesRef(lib, uid).set(
    { promptIds: favourite ? FieldValue.arrayUnion(promptId) : FieldValue.arrayRemove(promptId) },
    { merge: true }
  );
}

/** Part of the user delete cascade (rule 6): their stars in every library. */
export async function deleteFavouritesForUser(uid: string): Promise<void> {
  await Promise.all(Object.values(PROMPT_LIBRARIES).map(lib => favouritesRef(lib, uid).delete()));
}

/** Hard delete: the head doc and its whole version history. Admin-only path. */
export async function deletePrompt(lib: PromptLibraryDef, id: string): Promise<boolean> {
  const ref = promptRef(lib, id);
  const snap = await ref.get();
  if (!snap.exists) return false;

  const versions = await ref.collection(VERSIONS_SUBCOLLECTION).get();
  const batch = adminDb.batch();
  for (const v of versions.docs) batch.delete(v.ref);
  // The share index must go with it, or the public URL outlives the prompt and
  // resolves to a dangling promptId.
  const shareId = snap.data()?.share?.id;
  if (isValidShareId(shareId)) {
    batch.delete(adminDb.collection(SHARES_COLLECTION).doc(shareId));
  }
  batch.delete(ref);
  await batch.commit();
  await deleteImage(readStoredImage(snap.data()?.image));

  invalidateLibrary(lib);
  return true;
}

// ─── Sharing ─────────────────────────────────────────────────────────────────

/**
 * Share tokens are 32 base32 characters — ~160 bits. The public page is
 * unauthenticated, so the token IS the access control and has to be
 * unguessable at internet scale. The prompt's own Firestore id (20 chars, and
 * printed in internal URLs) deliberately is not used for this.
 */
const SHARE_ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const SHARE_ID_LENGTH = 32;

export function isValidShareId(v: unknown): v is string {
  return typeof v === 'string' && new RegExp(`^[${SHARE_ID_ALPHABET}]{${SHARE_ID_LENGTH}}$`).test(v);
}

function mintShareId(): string {
  const bytes = randomBytes(SHARE_ID_LENGTH);
  let out = '';
  for (let i = 0; i < SHARE_ID_LENGTH; i++) {
    out += SHARE_ID_ALPHABET[bytes[i] % SHARE_ID_ALPHABET.length];
  }
  return out;
}

/**
 * The prompt's share token, minting one on first use.
 *
 * Idempotent: copying the link twice yields the same URL, so a link already sent
 * to someone keeps working. Re-sharing after a revoke mints a NEW token, which
 * is the point of revoking.
 *
 * Runs in a transaction over the head document, so two people hitting "Copy
 * link" at the same moment cannot mint two tokens and leave one index doc
 * orphaned.
 */
export async function ensurePromptShare(
  lib: PromptLibraryDef,
  id: string,
  uid: string
): Promise<string | null> {
  const headRef = promptRef(lib, id);

  const result = await adminDb.runTransaction(async tx => {
    const snap = await tx.get(headRef);
    if (!snap.exists) return null;

    const existing = snap.data()?.share?.id;
    if (isValidShareId(existing)) return { shareId: existing, minted: false };

    const shareId = mintShareId();
    tx.update(headRef, {
      share: { id: shareId, createdBy: uid, createdTime: new Date().toISOString() },
    });
    tx.set(adminDb.collection(SHARES_COLLECTION).doc(shareId), {
      promptId: id,
      library: lib.id,
      createdBy: uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { shareId, minted: true };
  });

  if (!result) return null;
  if (result.minted) invalidateLibrary(lib);
  return result.shareId;
}

/**
 * Withdraws the public link.
 *
 * Both halves are deleted: the index entry (so the URL resolves to nothing) and
 * the head's `share` map (so the library stops offering the old URL). A later
 * re-share mints a fresh token — a revoked link is dead permanently, not
 * dormant.
 */
export async function revokePromptShare(lib: PromptLibraryDef, id: string): Promise<boolean> {
  const headRef = promptRef(lib, id);
  const snap = await headRef.get();
  if (!snap.exists) return false;

  const shareId = snap.data()?.share?.id;

  const batch = adminDb.batch();
  batch.update(headRef, { share: FieldValue.delete() });
  if (isValidShareId(shareId)) {
    batch.delete(adminDb.collection(SHARES_COLLECTION).doc(shareId));
  }
  await batch.commit();

  invalidateLibrary(lib);
  return true;
}

/**
 * Resolves a share token to the public projection of its prompt.
 *
 * The ONLY read path in this file with no caller-side authorisation, so what it
 * returns is the whole of what an anonymous visitor can ever see. Three refusals
 * are folded into one `null`, and must stay indistinguishable to the caller:
 * unknown token, deleted prompt, archived prompt.
 *
 * An **archived** prompt stops resolving on purpose. Archiving is how the team
 * retires a prompt, and a retired prompt must not keep serving itself to
 * whoever still holds the link.
 */
export async function getSharedPrompt(shareId: string): Promise<SharedPrompt | null> {
  if (!isValidShareId(shareId)) return null;

  const indexSnap = await adminDb.collection(SHARES_COLLECTION).doc(shareId).get();
  const promptId = indexSnap.data()?.promptId;
  const lib = promptLibraryFrom(indexSnap.data()?.library);
  if (typeof promptId !== 'string' || !promptId || !lib) return null;

  const headSnap = await promptRef(lib, promptId).get();
  if (!headSnap.exists) return null;

  const prompt = mapPrompt(headSnap as FirebaseFirestore.QueryDocumentSnapshot);
  // The index can outlive a revoke that half-committed; the head document is the
  // authority on whether this token is still live.
  if (prompt.shareId !== shareId) return null;
  if (prompt.isArchived) return null;

  // One extra doc get to label the model chips — the alternative is pulling the
  // whole library on a page that needs exactly one prompt.
  const taxonomySnap = await taxonomyRef(lib).get();
  const byId = new Map(mergeModels(readModels(taxonomySnap.data()?.models)).map(m => [m.id, m]));

  return {
    promptId,
    title: prompt.title,
    category: prompt.category,
    tags: prompt.tags,
    // An id with no registered model still renders — as itself, with a monogram —
    // exactly as `cleanModelIds` keeps retired ids rather than dropping them.
    models: prompt.llmTypes.map(
      id => byId.get(id) ?? { id, name: id, logo: null, addedAt: 0, builtin: false }
    ),
    text: prompt.text,
    textHtml: prompt.textHtml,
    image: prompt.image
      ? { url: await publicImageUrl(prompt.image), width: prompt.image.width, height: prompt.image.height }
      : null,
    library: lib.id,
    version: prompt.version,
    lastUpdatedTime: prompt.lastUpdatedTime,
  };
}

// ─── Taxonomy ────────────────────────────────────────────────────────────────

function readTaxonomyDoc(lib: PromptLibraryDef, snap: FirebaseFirestore.DocumentSnapshot): PromptTaxonomy {
  if (!snap.exists) return { ...EMPTY_TAXONOMY, tags: [...lib.seedTags] };
  const d = snap.data() ?? {};
  return {
    categories: dedupeLabels(d.categories, MAX_CATEGORIES),
    tags: dedupeLabels(d.tags, MAX_TAGS),
    models: readModels(d.models),
  };
}

/**
 * Adds labels to the managed lists, skipping the write entirely when every
 * label is already known — which is the common case, so coining a label costs a
 * write but reusing one costs nothing.
 */
export async function mergeTaxonomy(
  lib: PromptLibraryDef,
  categories: string[],
  tags: string[],
  models: { id: string; name: string }[] = []
): Promise<PromptTaxonomy> {
  const ref = taxonomyRef(lib);
  const snap = await ref.get();
  const current = readTaxonomyDoc(lib, snap);

  const known = new Set(current.models.map(m => m.id));
  const addedModels: PromptModel[] = [];
  for (const m of models) {
    const id = typeof m?.id === 'string' ? m.id.toLowerCase() : '';
    if (!isValidModelId(id) || known.has(id)) continue;
    known.add(id);
    addedModels.push({
      id,
      name: cleanLabel(m.name) || id,
      logo: null,
      // Monotonic and never reused, so "most recently added" survives a rename.
      addedAt: Date.now() + addedModels.length,
      builtin: false,
    });
  }

  const next: PromptTaxonomy = {
    categories: dedupeLabels([...current.categories, ...categories], MAX_CATEGORIES),
    tags: dedupeLabels([...current.tags, ...tags], MAX_TAGS),
    models: [...current.models, ...addedModels].slice(0, MAX_MODELS),
  };

  const unchanged =
    next.categories.length === current.categories.length &&
    next.tags.length === current.tags.length &&
    addedModels.length === 0;
  if (unchanged && snap.exists) return current;

  await ref.set({ ...next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  invalidateLibrary(lib);
  return next;
}

/** Removes a label from the managed lists. Prompts already carrying it keep it —
 *  the list governs what is offered, not what exists. */
export async function removeTaxonomyLabel(
  lib: PromptLibraryDef,
  kind: 'category' | 'tag' | 'model',
  label: string
): Promise<PromptTaxonomy> {
  const ref = taxonomyRef(lib);
  const snap = await ref.get();
  const current = readTaxonomyDoc(lib, snap);

  const target = cleanLabel(label).toLowerCase();
  const next: PromptTaxonomy =
    kind === 'category'
      ? { ...current, categories: current.categories.filter(c => c.toLowerCase() !== target) }
      : kind === 'tag'
        ? { ...current, tags: current.tags.filter(t => t.toLowerCase() !== target) }
        : { ...current, models: current.models.filter(m => m.id !== target) };

  await ref.set({ ...next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  invalidateLibrary(lib);
  return next;
}
