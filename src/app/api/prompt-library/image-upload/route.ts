import { NextResponse } from 'next/server';
import { readJsonBody } from '@/lib/middleware/apiHelpers';
import { createImageUpload } from '@/lib/services/libraryImageService';
import { withLibraryAuth } from '../_guard';

/**
 * POST /api/prompt-library/image-upload?library=captions  { contentType, bytes }
 *
 * Signs a slot the browser PUTs one image into, so the bytes never cross Vercel
 * (rule 9i). Creating or editing a prompt then names the `uploadId`, which is
 * when the image is checked and stored. `no-store`: every call mints a new slot.
 */
export const POST = withLibraryAuth('prompt-library image-upload POST', async (req, { token, lib }) => {
  if (!lib.hasImages) return NextResponse.json({ error: 'This library has no images' }, { status: 400 });

  const read = await readJsonBody(req, 1_000);
  if (!read.ok) return read.response;
  const body = read.body as { contentType?: unknown; bytes?: unknown } | null;

  const slot = await createImageUpload(token.uid, body?.contentType, body?.bytes);
  return NextResponse.json(slot, { headers: { 'Cache-Control': 'no-store' } });
});
