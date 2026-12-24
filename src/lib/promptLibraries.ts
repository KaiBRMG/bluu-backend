/**
 * The two prompt libraries. Client-safe.
 *
 * The Visual Caption Library is the Prompt Library with one image per prompt
 * and no models.
 * Everything else — service, API routes, context, components — is shared and
 * takes one of these definitions; nothing may branch on the id when a field
 * here can say it instead. See documentation/prompt-library.md.
 *
 * Each library has its OWN collections and its own page permission, so an id
 * from one does not exist in the other. Only the public share index is common:
 * its entries name the library they belong to.
 */
export type PromptLibraryId = 'prompts' | 'captions';

export interface PromptLibraryDef {
  id: PromptLibraryId;
  /** The page permission every route checks. */
  pageId: string;
  /** Where the page lives. With models, the chosen one is the next path segment. */
  basePath: string;
  /** Each prompt carries exactly one image, required when it is created. */
  hasImages: boolean;
  /** Each prompt targets one or more AI models. Without, `llmTypes` is always empty. */
  hasModels: boolean;
  collections: { prompts: string; meta: string; favourites: string };
  /**
   * Tags a library starts with. They apply only until its taxonomy document is
   * first written, which stores them; from then on that document is the list, so
   * a tag someone removes stays removed.
   */
  seedTags: readonly string[];
  /** sessionStorage key of the client's copy. Bump the suffix when its shape changes. */
  cacheKey: string;
  /** localStorage prefix for the prompts last copied on this computer. */
  recentKey: string;
}

/** From the team's shared image folders, without their `#` and `#1` sort prefixes. */
const CAPTION_SEED_TAGS = [
  '☝️ TORSO',
  '🎨 ARTSY',
  '💿 ALBUMS',
  '🔎 404',
  'BODY (SFW) 🦵',
  'BODY 🦵',
  'CANDID 🖼️',
  'CENSORED 🔞',
  'CREATORS 🧍',
  'CUM 💦',
  'DOUBLE POSTS 🪢',
  'DUO 👥',
  'FACE 👦🏻',
  'FEET 🦶',
  'KINK ⛓️‍💥',
  'SELFIES 🤳',
  'SOFT ☁️',
  'STUDIO 🎥',
  'TEASE 💋',
  'TOY 🦴',
  'DICK 🍆',
  'DICK (BULGE) 🖲️',
  'ASS + DICK 🍑🍆',
  'ASS 🍑',
  '📸 EDITS',
  '🔥 BEST',
] as const;

export const PROMPT_LIBRARIES: Record<PromptLibraryId, PromptLibraryDef> = {
  prompts: {
    id: 'prompts',
    pageId: 'apps-prompt-library',
    basePath: '/applications/apps-prompt-library',
    hasImages: false,
    hasModels: true,
    collections: {
      prompts: 'prompt-library',
      meta: 'prompt-library-meta',
      favourites: 'prompt-library-favourites',
    },
    seedTags: [],
    cacheKey: 'bluu_prompt_library_v4',
    recentKey: 'bluu_prompt_recent',
  },
  captions: {
    id: 'captions',
    pageId: 'visual-caption-library',
    basePath: '/applications/visual-caption-library',
    hasImages: true,
    hasModels: false,
    collections: {
      prompts: 'caption-library',
      meta: 'caption-library-meta',
      favourites: 'caption-library-favourites',
    },
    seedTags: CAPTION_SEED_TAGS,
    cacheKey: 'bluu_caption_library_v1',
    recentKey: 'bluu_caption_recent',
  },
};

/**
 * Reads a `library` value from a URL, a deep link or a stored share. Absent
 * means the Prompt Library: links, share docs and open renderers from before the
 * second library existed carry none. Anything unknown is `null`.
 */
export function promptLibraryFrom(value: unknown): PromptLibraryDef | null {
  if (value === undefined || value === null) return PROMPT_LIBRARIES.prompts;
  return value === 'prompts' || value === 'captions' ? PROMPT_LIBRARIES[value] : null;
}

/** Longest side of the picture a card shows, and of the one the drawer shows. */
export const LIBRARY_THUMB_EDGE = 640;
export const LIBRARY_IMAGE_EDGE = 2048;

/** What the browser may send to Storage. HEIC is converted before it gets this far. */
export const LIBRARY_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
export const MAX_LIBRARY_IMAGE_BYTES = 15 * 1024 * 1024;
