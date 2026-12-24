import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  createPrompt,
  getFavouriteIds,
  getPromptLibraryFor,
  getPromptViewer,
  MAX_TEXT_LENGTH,
  projectPrompt,
} from '@/lib/services/promptLibraryService';
import { isValidModelId, MAX_MODELS_PER_PROMPT } from '@/types/promptLibrary';
import { withLibraryAuth } from './_guard';

/**
 * GET /api/prompt-library[?library=captions]
 *
 * The library AS THIS CALLER MAY SEE IT, in one response: head docs (each carrying its current text)
 * plus the managed taxonomy. Search, the LLM pages and the open prompts all run
 * off this single payload — the versions subcollection is a separate, lazy call.
 *
 * `?stamp=` is the `stamp` of the copy the client already holds. When nothing has
 * changed the answer is `{ unchanged: true }`, so the check a returning window
 * makes does not send the whole library again (rule 9i).
 */
export const GET = withLibraryAuth('prompt-library GET', async (req, { token, lib }) => {
  // Filtered per caller: a prompt that is not theirs is simply absent.
  const viewer = await getPromptViewer(token.uid, token.admin === true);
  const [{ prompts, taxonomy }, starred] = await Promise.all([
    getPromptLibraryFor(lib, viewer),
    getFavouriteIds(lib, token.uid),
  ]);
  const visible = new Set(prompts.map(p => p.id));
  const payload = {
    prompts,
    taxonomy,
    viewer: { isAdmin: viewer.isAdmin, groups: viewer.groups },
    favourites: starred.filter(id => visible.has(id)),
  };
  const stamp = createHash('sha256').update(JSON.stringify(payload)).digest('base64url');
  // Per-person response: never storable by a shared cache, and the client keeps
  // its own sessionStorage copy, so the browser cache adds nothing either.
  return NextResponse.json(
    req.nextUrl.searchParams.get('stamp') === stamp ? { unchanged: true } : { ...payload, stamp },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
});

/**
 * POST /api/prompt-library
 * Creates a prompt at version 1. Anyone with the page may create.
 */
export const POST = withLibraryAuth('prompt-library POST', async (req, { token, lib }) => {
  const body = await req.json();

  if (typeof body?.title !== 'string' || !body.title.trim()) {
    return NextResponse.json({ error: 'A title is required' }, { status: 400 });
  }
  if (typeof body?.text !== 'string' || !body.text.trim()) {
    return NextResponse.json({ error: 'Prompt text is required' }, { status: 400 });
  }
  if (body.text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `Prompt text exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit` },
      { status: 400 }
    );
  }
  // The rich body is optional — a prompt written without a single mark stays
  // plain in Firestore — but it must be markup or nothing when it is sent.
  if (body?.textHtml !== undefined && body.textHtml !== null && typeof body.textHtml !== 'string') {
    return NextResponse.json({ error: 'Malformed prompt body' }, { status: 400 });
  }
  // Where prompts have models, one may target several but must target at least one.
  if (
    lib.hasModels &&
    (!Array.isArray(body?.llmTypes) ||
      body.llmTypes.length === 0 ||
      body.llmTypes.length > MAX_MODELS_PER_PROMPT ||
      !body.llmTypes.every(isValidModelId))
  ) {
    return NextResponse.json({ error: 'Choose at least one model' }, { status: 400 });
  }
  if (typeof body?.category !== 'string' || !body.category.trim()) {
    return NextResponse.json({ error: 'A category is required' }, { status: 400 });
  }

  const prompt = await createPrompt(lib, body, token.uid);
  const viewer = await getPromptViewer(token.uid, token.admin === true);
  return NextResponse.json({ prompt: await projectPrompt(prompt, viewer) }, { status: 201 });
});
