import 'server-only';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { adminStorage } from '@/lib/firebase-admin';
import { ALLOWED_IMAGE_FORMATS } from '@/lib/modelSubmissions';
import {
  LIBRARY_IMAGE_EDGE,
  LIBRARY_IMAGE_TYPES,
  LIBRARY_THUMB_EDGE,
  MAX_LIBRARY_IMAGE_BYTES,
} from '@/lib/promptLibraries';
import type { PromptImage, StoredPromptImage } from '@/types/promptLibrary';

/**
 * The one image a Visual Caption Library prompt carries.
 *
 * The browser PUTs the original straight to Storage over a signed URL (rule 9i),
 * into a per-person holding path. Saving the prompt then decodes it, writes two
 * WebPs (full and thumbnail) under an unguessable id, and drops the original.
 * Re-encoding is the validation: the declared type is only a claim, and it also
 * strips EXIF, including any GPS position.
 *
 * Reads are signed URLs, never download tokens: a token URL would keep working
 * after a prompt is unshared or its public link withdrawn.
 */
const ROOT = 'caption-library';
const UPLOAD_TTL_MS = 10 * 60 * 1000;
const PUBLIC_READ_TTL_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
/** Guards against a decompression bomb; same ceiling as the other upload paths. */
const LIMIT_INPUT_PIXELS = 80_000_000;
/** Contents never change under an id, so a browser may keep them for good. */
const CACHE_CONTROL = 'private, max-age=604800, immutable';

const ID_RE = /^[a-f0-9]{32}$/;
const newId = () => randomBytes(16).toString('hex');

const uploadPath = (uid: string, uploadId: string) => `${ROOT}/uploads/${uid}/${uploadId}`;
const fullPath = (id: string) => `${ROOT}/images/${id}.webp`;
const thumbPath = (id: string) => `${ROOT}/images/${id}_thumb.webp`;

/** A refusal whose message is written for the person uploading. */
export class LibraryImageRejected extends Error {}

export async function createImageUpload(
  uid: string,
  contentType: unknown,
  bytes: unknown
): Promise<{ uploadId: string; uploadUrl: string }> {
  if (!(LIBRARY_IMAGE_TYPES as readonly unknown[]).includes(contentType)) {
    throw new LibraryImageRejected('Use a JPEG, PNG, WebP or AVIF image.');
  }
  if (typeof bytes !== 'number' || !(bytes > 0) || bytes > MAX_LIBRARY_IMAGE_BYTES) {
    throw new LibraryImageRejected('Keep the image under 15MB.');
  }
  const uploadId = newId();
  const [uploadUrl] = await adminStorage
    .bucket()
    .file(uploadPath(uid, uploadId))
    .getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + UPLOAD_TTL_MS,
      contentType: contentType as string,
    });
  return { uploadId, uploadUrl };
}

/** Turns the caller's own upload into a stored image. The path carries their uid, so nobody can claim another's. */
export async function ingestImageUpload(uid: string, uploadId: unknown): Promise<StoredPromptImage> {
  if (typeof uploadId !== 'string' || !ID_RE.test(uploadId)) {
    throw new LibraryImageRejected('Add an image.');
  }
  const bucket = adminStorage.bucket();
  const source = bucket.file(uploadPath(uid, uploadId));

  let size: number;
  try {
    // The signature cannot cap the size, so it is checked before any byte is read.
    size = Number((await source.getMetadata())[0].size);
  } catch {
    throw new LibraryImageRejected('The image did not finish uploading. Try again.');
  }

  try {
    if (size > MAX_LIBRARY_IMAGE_BYTES) throw new LibraryImageRejected('Keep the image under 15MB.');
    const [original] = await source.download();

    const encode = (edge: number, quality: number) =>
      sharp(original, { limitInputPixels: LIMIT_INPUT_PIXELS, animated: false })
        .rotate()
        .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer({ resolveWithObject: true });

    let full: Awaited<ReturnType<typeof encode>>;
    let thumb: Awaited<ReturnType<typeof encode>>;
    try {
      const { format } = await sharp(original, { limitInputPixels: LIMIT_INPUT_PIXELS }).metadata();
      if (!(ALLOWED_IMAGE_FORMATS as readonly (string | undefined)[]).includes(format)) throw new Error('format');
      [full, thumb] = await Promise.all([encode(LIBRARY_IMAGE_EDGE, 88), encode(LIBRARY_THUMB_EDGE, 76)]);
    } catch {
      throw new LibraryImageRejected('That file could not be read as an image. Use a JPEG, PNG, WebP or AVIF.');
    }

    const id = newId();
    const metadata = { contentType: 'image/webp', cacheControl: CACHE_CONTROL };
    await Promise.all([
      bucket.file(fullPath(id)).save(full.data, { metadata }),
      bucket.file(thumbPath(id)).save(thumb.data, { metadata }),
    ]);
    return { id, width: full.info.width, height: full.info.height };
  } finally {
    await source.delete({ ignoreNotFound: true }).catch(() => null);
  }
}

/** Best effort: a leftover object costs storage, and must not fail a write that succeeded. */
export async function deleteImage(image: StoredPromptImage | null): Promise<void> {
  if (!image) return;
  const bucket = adminStorage.bucket();
  await Promise.all(
    [fullPath(image.id), thumbPath(image.id)].map(path =>
      bucket
        .file(path)
        .delete({ ignoreNotFound: true })
        .catch(err => console.error('[libraryImage] delete failed:', path, err))
    )
  );
}

export function readStoredImage(v: unknown): StoredPromptImage | null {
  const d = v as Partial<StoredPromptImage> | null | undefined;
  if (typeof d?.id !== 'string' || !ID_RE.test(d.id)) return null;
  return { id: d.id, width: Number(d.width) || 1, height: Number(d.height) || 1 };
}

// One URL per object per UTC day. A fresh signature on every read would defeat
// the browser cache and change the library's `stamp` each time it is asked for.
let signed: { day: number; urls: Map<string, Promise<string>> } = { day: 0, urls: new Map() };

function dayUrl(path: string): Promise<string> {
  const day = Math.floor(Date.now() / DAY) * DAY;
  if (signed.day !== day) signed = { day, urls: new Map() };
  const { urls } = signed;
  let url = urls.get(path);
  if (!url) {
    url = adminStorage
      .bucket()
      .file(path)
      // Two days, so a copy fetched just before midnight still has a day left.
      .getSignedUrl({ version: 'v4', action: 'read', accessibleAt: day, expires: day + 2 * DAY })
      .then(([u]) => u);
    url.catch(() => urls.delete(path));
    urls.set(path, url);
  }
  return url;
}

/** For signed-in people who may open the prompt. */
export async function withImageUrls(image: StoredPromptImage): Promise<PromptImage> {
  const [url, thumbUrl] = await Promise.all([dayUrl(fullPath(image.id)), dayUrl(thumbPath(image.id))]);
  return { ...image, url, thumbUrl };
}

/** For the public page: minutes, so a withdrawn link stops showing the image too. */
export async function publicImageUrl(image: StoredPromptImage): Promise<string> {
  const [url] = await adminStorage
    .bucket()
    .file(fullPath(image.id))
    .getSignedUrl({ version: 'v4', action: 'read', expires: Date.now() + PUBLIC_READ_TTL_MS });
  return url;
}
