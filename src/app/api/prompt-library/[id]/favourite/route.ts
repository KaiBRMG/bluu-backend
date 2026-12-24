import { NextResponse } from 'next/server';
import { setFavourite } from '@/lib/services/promptLibraryService';
import { withPromptAuth } from '../../_guard';

/**
 * PUT /api/prompt-library/[id]/favourite  { favourite: boolean }
 *
 * The caller's own star. `view` is enough: it changes nothing about the prompt
 * and nobody else can see it.
 */
export const PUT = withPromptAuth('prompt-library favourite PUT', 'view', async (req, { lib, token, id }) => {
  const body = await req.json().catch(() => null);
  if (typeof body?.favourite !== 'boolean') {
    return NextResponse.json({ error: 'favourite must be true or false' }, { status: 400 });
  }
  await setFavourite(lib, token.uid, id, body.favourite);
  return NextResponse.json({ ok: true });
});
