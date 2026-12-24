import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { handleApiError } from '@/lib/middleware/apiHelpers';
import { deletePrompt, projectPrompt, updatePromptMeta } from '@/lib/services/promptLibraryService';
import { isValidModelId, MAX_MODELS_PER_PROMPT, type PromptMetaInput } from '@/types/promptLibrary';
import { promptLibraryFrom } from '@/lib/promptLibraries';
import { withPromptAuth } from '../_guard';
import type { DecodedIdToken } from 'firebase-admin/auth';

/**
 * PATCH /api/prompt-library/[id]
 * Title / category / tags / LLM / archive state. Editors and admins only. Does not cut a new version —
 * version history tracks the prompt TEXT, which moves through the versions route.
 */
export const PATCH = withPromptAuth('prompt-library PATCH', 'edit', async (req, { lib, id, token, viewer }) => {
  const body = await req.json();

  if (
    lib.hasModels &&
    body?.llmTypes !== undefined &&
    (!Array.isArray(body.llmTypes) ||
      body.llmTypes.length === 0 ||
      body.llmTypes.length > MAX_MODELS_PER_PROMPT ||
      !body.llmTypes.every(isValidModelId))
  ) {
    return NextResponse.json({ error: 'Choose at least one model' }, { status: 400 });
  }
  if (body?.title !== undefined && (typeof body.title !== 'string' || !body.title.trim())) {
    return NextResponse.json({ error: 'Title cannot be empty' }, { status: 400 });
  }
  if (body?.category !== undefined && (typeof body.category !== 'string' || !body.category.trim())) {
    return NextResponse.json({ error: 'Category cannot be empty' }, { status: 400 });
  }

  const input: PromptMetaInput = {
    llmTypes: body?.llmTypes,
    category: body?.category,
    title: body?.title,
    tags: Array.isArray(body?.tags) ? body.tags : undefined,
    isArchived: typeof body?.isArchived === 'boolean' ? body.isArchived : undefined,
    imageUploadId: body?.imageUploadId,
  };

  const prompt = await updatePromptMeta(lib, id, input, token.uid);
  if (!prompt) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 });
  return NextResponse.json({ prompt: await projectPrompt(prompt, viewer) });
});

/**
 * DELETE /api/prompt-library/[id]
 *
 * Hard delete, including the whole version history. Requires the ADMIN CLAIM,
 * not the page permission: archiving is the reversible action anyone with the
 * page can take, and destroying an audit trail is a different kind of act.
 */
export const DELETE = withAuth(async (
  req: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ id: string }>
) => {
  try {
    if (token.admin !== true) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    const lib = promptLibraryFrom(req.nextUrl.searchParams.get('library'));
    if (!lib) return NextResponse.json({ error: 'Unknown library' }, { status: 400 });
    const { id } = await params;
    const ok = await deletePrompt(lib, id);
    if (!ok) return NextResponse.json({ error: 'Prompt not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err, 'prompt-library DELETE');
  }
});
