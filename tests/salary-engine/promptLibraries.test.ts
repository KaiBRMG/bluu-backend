/**
 * The two prompt libraries share their code, so what keeps them apart is the
 * definition each request resolves to.
 */
import { getPageDef } from '@/lib/definitions';
import { PROMPT_LIBRARIES, promptLibraryFrom } from '@/lib/promptLibraries';
import { promptDeepLink } from '@/lib/promptShareUrl';
import { resolveRoute } from '@/lib/routes';

const { prompts, captions } = PROMPT_LIBRARIES;

describe('promptLibraryFrom', () => {
  it('reads an absent library as the Prompt Library, for old links and old renderers', () => {
    expect(promptLibraryFrom(null)).toBe(prompts);
    expect(promptLibraryFrom(undefined)).toBe(prompts);
  });
  it('resolves known ids and refuses anything else', () => {
    expect(promptLibraryFrom('captions')).toBe(captions);
    for (const bad of ['', 'Captions', 'toString', '__proto__', 1, {}]) expect(promptLibraryFrom(bad)).toBeNull();
  });
});

describe('definitions', () => {
  it('share no collection, cache key or permission', () => {
    const own = (l: typeof prompts) => [l.pageId, l.basePath, l.cacheKey, l.recentKey, ...Object.values(l.collections)];
    expect(new Set([...own(prompts), ...own(captions)]).size).toBe(own(prompts).length * 2);
  });
  it('seed tags in the Visual Caption Library only, each once and carrying an emoji', () => {
    expect(prompts.seedTags).toEqual([]);
    expect(new Set(captions.seedTags).size).toBe(26);
    for (const tag of captions.seedTags) {
      expect(tag).toMatch(/\p{Extended_Pictographic}/u);
      expect(tag.length).toBeLessThanOrEqual(48);
    }
  });
  it('match a registered page', () => {
    for (const lib of [prompts, captions]) {
      expect(getPageDef(lib.pageId)?.href).toBe(lib.basePath);
      expect(resolveRoute(lib.basePath)?.id).toBe(lib.pageId);
    }
  });
});

describe('promptDeepLink', () => {
  it('keeps the original form for prompts and names the other library', () => {
    expect(promptDeepLink('abc', 'prompts')).toBe('bluu://prompt?id=abc');
    expect(promptDeepLink('abc', 'captions')).toBe('bluu://prompt?id=abc&library=captions');
  });
});
