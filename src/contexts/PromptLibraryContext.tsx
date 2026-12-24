'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '@/components/AuthProvider';
import { apiRequest } from '@/lib/clientApi';
import { getCache, setCache, invalidateCache } from '@/lib/queryCache';
import { PROMPT_LIBRARIES, type PromptLibraryDef, type PromptLibraryId } from '@/lib/promptLibraries';
import {
  EMPTY_TAXONOMY,
  EMPTY_VIEWER,
  mergeModels,
  type PromptAccess,
  type PromptAccessChange,
  type PromptCreateInput,
  type PromptDocument,
  type PromptRole,
  type PromptMetaInput,
  type PromptModel,
  type PromptTaxonomy,
  type PromptViewerInfo,
  type PromptVersion,
} from '@/types/promptLibrary';

const TTL = 5 * 60 * 1000;

interface Snapshot {
  prompts: PromptDocument[];
  taxonomy: PromptTaxonomy;
  /** Who the server says the caller is — never inferred on the client. */
  viewer: PromptViewerInfo;
  /** The caller's starred prompt ids, oldest star first. */
  favourites: string[];
  /** The server's fingerprint of this copy, sent back to ask whether it changed. */
  stamp: string;
  /** When the server last confirmed this copy. Edits made here do not move it. */
  fetchedAt: number;
}

const EMPTY_SNAPSHOT: Snapshot = {
  prompts: [],
  taxonomy: EMPTY_TAXONOMY,
  viewer: EMPTY_VIEWER,
  favourites: [],
  stamp: '',
  fetchedAt: 0,
};

function toSnapshot(body: Partial<Snapshot>): Snapshot {
  return {
    prompts: body.prompts ?? [],
    taxonomy: body.taxonomy ?? EMPTY_TAXONOMY,
    viewer: body.viewer ?? EMPTY_VIEWER,
    favourites: body.favourites ?? [],
    stamp: body.stamp ?? '',
    fetchedAt: Date.now(),
  };
}

/** What a save carries beyond the text: the rich body and the author's note. */
export interface SaveVersionInput {
  text: string;
  textHtml: string | null;
  editNote: string;
  basedOn: number;
}

/** The same body, aimed at a version that already exists rather than a new one. */
export interface OverwriteVersionInput {
  text: string;
  textHtml: string | null;
  editNote: string;
  /** The version being written over — the one on screen, head or not. */
  version: number;
}

export type AccessChangeInput = PromptAccessChange;

/** Who and what to save; the image, where the library has them, is uploaded on the way. */
type WithoutUpload<T> = Omit<T, 'imageUploadId'>;

interface PromptLibraryValue extends Snapshot {
  /** Which library this is, and what its prompts carry. */
  lib: PromptLibraryDef;
  loading: boolean;
  error: string | null;
  refresh: () => void;
  /**
   * Asks the server for changes if this copy is over five minutes old, without a
   * loading state. The page copies prompts straight from this copy, so a window
   * left open would otherwise hand out text a colleague has since replaced.
   */
  revalidate: () => Promise<void>;
  setFavourite: (id: string, favourite: boolean) => Promise<void>;

  /** Built-ins plus everything the team has added, most recently added first. */
  models: PromptModel[];
  modelsById: Record<string, PromptModel>;

  /** Version history, lazily fetched per prompt and kept for the session. */
  getVersions: (id: string) => Promise<PromptVersion[]>;

  createPrompt: (input: WithoutUpload<PromptCreateInput>, image?: File) => Promise<PromptDocument>;
  saveVersion: (
    id: string,
    input: SaveVersionInput
  ) => Promise<{ prompt: PromptDocument; version: PromptVersion }>;
  /** Saves over an existing version instead of appending one. */
  overwriteVersion: (
    id: string,
    input: OverwriteVersionInput
  ) => Promise<{ prompt: PromptDocument; version: PromptVersion }>;
  /** `image` replaces the prompt's image. */
  updateMeta: (id: string, input: WithoutUpload<PromptMetaInput>, image?: File) => Promise<PromptDocument>;
  removePrompt: (id: string) => Promise<void>;

  /**
   * Mints (or returns) the prompt's public link. Idempotent — copying twice
   * gives the same URL, so a link already sent keeps working.
   */
  shareLink: (id: string) => Promise<string>;
  /** Withdraws the public link. A later re-share mints a NEW one. */
  revokeShare: (id: string) => Promise<void>;
  /**
   * Applies a delta to who the prompt is shared with. Patches state from the
   * response — the library is never re-read. Resolves to what the caller holds
   * NOW; `null` means they lost the prompt and it has left their board.
   */
  updateAccess: (id: string, change: AccessChangeInput) => Promise<PromptRole | null>;

  addLabels: (input: {
    categories?: string[];
    tags?: string[];
    models?: { id: string; name: string }[];
  }) => Promise<void>;
  removeLabel: (kind: 'category' | 'tag' | 'model', label: string) => Promise<void>;
}

const PromptLibraryContext = createContext<PromptLibraryValue | null>(null);

async function readError(res: Response, fallback: string): Promise<never> {
  let message = fallback;
  try {
    const body = await res.json();
    if (typeof body?.error === 'string') message = body.error;
  } catch {
    // Non-JSON error body — the fallback stands.
  }
  throw new Error(message);
}

/**
 * Holds one whole library for its route subtree: the Prompt Library, or the
 * Visual Caption Library. Every component below reads which from `lib`.
 *
 * Mounted from the segment layout, so moving between the home screen, an LLM
 * page and a drawer re-uses one fetch rather than issuing three. Mutations
 * patch this state and the sessionStorage mirror in place — a save never
 * triggers a re-read of the collection.
 */
export function PromptLibraryProvider({
  library,
  children,
}: {
  library: PromptLibraryId;
  children: React.ReactNode;
}) {
  const lib = PROMPT_LIBRARIES[library];
  const { user } = useAuth();
  const request = useCallback(
    (path: string, options?: RequestInit) =>
      apiRequest(`/api/prompt-library${path}${path.includes('?') ? '&' : '?'}library=${lib.id}`, options),
    [lib]
  );
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Version histories are far larger than the head docs and are only needed on
  // the drawer, so they are fetched on demand and memoised for the session.
  const versionCache = useRef(new Map<string, PromptVersion[]>());

  // Counts changes made here, so an answer the server composed before one of them
  // is thrown away instead of undoing it on screen.
  const edits = useRef(0);
  const commit = useCallback((update: (prev: Snapshot) => Snapshot) => {
    edits.current += 1;
    setSnapshot(prev => {
      const next = update(prev);
      setCache(lib.cacheKey, next);
      return next;
    });
  }, [lib]);

  const { stamp, fetchedAt, prompts: held } = snapshot;
  const checking = useRef(false);
  const revalidate = useCallback(async () => {
    if (!fetchedAt || checking.current || Date.now() - fetchedAt < TTL) return;
    checking.current = true;
    const before = edits.current;
    try {
      const res = await request(`?stamp=${encodeURIComponent(stamp)}`);
      if (!res.ok) return;
      const body = await res.json();
      if (edits.current !== before) return;
      if (body.unchanged) {
        commit(prev => ({ ...prev, fetchedAt: Date.now() }));
        return;
      }
      const next = toSnapshot(body);
      const known = new Map(held.map(p => [p.id, p.lastUpdatedTime]));
      for (const p of next.prompts) {
        if (known.get(p.id) !== p.lastUpdatedTime) versionCache.current.delete(p.id);
      }
      commit(() => next);
    } catch {
      // Offline or a dropped request: keep what is on screen, ask again on the next return.
    } finally {
      checking.current = false;
    }
  }, [stamp, fetchedAt, held, commit, request]);

  const refresh = useCallback(() => {
    invalidateCache(lib.cacheKey);
    versionCache.current.clear();
    setRefreshKey(k => k + 1);
  }, [lib]);

  useEffect(() => {
    if (!user) return;

    const cached = getCache<Snapshot>(lib.cacheKey, TTL);
    if (cached && Date.now() - cached.fetchedAt < TTL) {
      setSnapshot(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const res = await request('');
        if (!res.ok) await readError(res, 'Failed to load the prompt library');
        const body = await res.json();
        if (cancelled) return;

        const next = toSnapshot(body);
        setSnapshot(next);
        setCache(lib.cacheKey, next);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load the prompt library');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, refreshKey, lib, request]);

  const getVersions = useCallback(async (id: string) => {
    const hit = versionCache.current.get(id);
    if (hit) return hit;

    const res = await request(`/${id}/versions`);
    if (!res.ok) await readError(res, 'Failed to load version history');
    const body = await res.json();
    const versions: PromptVersion[] = body.versions ?? [];
    versionCache.current.set(id, versions);
    return versions;
  }, [request]);

  /** Sends an image straight to Storage and returns the id a save claims it with. */
  const uploadImage = useCallback(
    async (image: File): Promise<string> => {
      const res = await request('/image-upload', {
        method: 'POST',
        body: JSON.stringify({ contentType: image.type, bytes: image.size }),
      });
      if (!res.ok) await readError(res, 'Failed to upload the image');
      const { uploadId, uploadUrl } = (await res.json()) as { uploadId: string; uploadUrl: string };
      // The signature pins the content type, so it has to be sent exactly.
      const put = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': image.type },
        body: image,
      }).catch(() => null);
      if (!put?.ok) throw new Error('The image did not upload. Check your connection and try again.');
      return uploadId;
    },
    [request]
  );

  const createPrompt = useCallback(
    async (input: WithoutUpload<PromptCreateInput>, image?: File) => {
      const imageUploadId = image && (await uploadImage(image));
      const res = await request('', {
        method: 'POST',
        body: JSON.stringify({ ...input, imageUploadId }),
      });
      if (!res.ok) await readError(res, 'Failed to create the prompt');
      const { prompt } = (await res.json()) as { prompt: PromptDocument };

      commit(prev => {
        const next: Snapshot = {
          ...prev,
          prompts: [prompt, ...prev.prompts],
          taxonomy: {
            ...prev.taxonomy,
            categories: prev.taxonomy.categories.includes(prompt.category)
              ? prev.taxonomy.categories
              : [...prev.taxonomy.categories, prompt.category],
            tags: Array.from(new Set([...prev.taxonomy.tags, ...prompt.tags])),
          },
        };
        return next;
      });
      return prompt;
    },
    [commit, request, uploadImage]
  );

  const saveVersion = useCallback(async (id: string, input: SaveVersionInput) => {
    const res = await request(`/${id}/versions`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) await readError(res, 'Failed to save the new version');
    const result = (await res.json()) as { prompt: PromptDocument; version: PromptVersion };

    const known = versionCache.current.get(id);
    if (known) versionCache.current.set(id, [result.version, ...known]);

    commit(prev => {
      const next: Snapshot = {
        ...prev,
        prompts: prev.prompts.map(p => (p.id === id ? result.prompt : p)),
      };
      return next;
    });
    return result;
  }, [commit, request]);

  /**
   * Writes over a version that already exists. The cached history is patched in
   * place rather than re-fetched — the response carries the version exactly as
   * stored, so a re-read would only confirm what we already hold.
   */
  const overwriteVersion = useCallback(async (id: string, input: OverwriteVersionInput) => {
    const res = await request(`/${id}/versions`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    if (!res.ok) await readError(res, 'Failed to save the version');
    const result = (await res.json()) as { prompt: PromptDocument; version: PromptVersion };

    const known = versionCache.current.get(id);
    if (known) {
      versionCache.current.set(
        id,
        known.map(v => (v.version === result.version.version ? result.version : v))
      );
    }

    commit(prev => {
      const next: Snapshot = {
        ...prev,
        prompts: prev.prompts.map(p => (p.id === id ? result.prompt : p)),
      };
      return next;
    });
    return result;
  }, [commit, request]);

  const updateMeta = useCallback(async (id: string, input: WithoutUpload<PromptMetaInput>, image?: File) => {
    const imageUploadId = image && (await uploadImage(image));
    const res = await request(`/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...input, imageUploadId }),
    });
    if (!res.ok) await readError(res, 'Failed to update the prompt');
    const { prompt } = (await res.json()) as { prompt: PromptDocument };

    commit(prev => {
      const next: Snapshot = {
        ...prev,
        prompts: prev.prompts.map(p => (p.id === id ? prompt : p)),
        taxonomy: {
          ...prev.taxonomy,
          categories: prev.taxonomy.categories.includes(prompt.category)
            ? prev.taxonomy.categories
            : [...prev.taxonomy.categories, prompt.category],
          tags: Array.from(new Set([...prev.taxonomy.tags, ...prompt.tags])),
        },
      };
      return next;
    });
    return prompt;
  }, [commit, request, uploadImage]);

  const removePrompt = useCallback(async (id: string) => {
    const res = await request(`/${id}`, { method: 'DELETE' });
    if (!res.ok) await readError(res, 'Failed to delete the prompt');

    versionCache.current.delete(id);
    commit(prev => {
      const next: Snapshot = { ...prev, prompts: prev.prompts.filter(p => p.id !== id) };
      return next;
    });
  }, [commit, request]);

  /** Patches one prompt's `shareId` in state and the sessionStorage mirror —
   *  no write is ever followed by a re-read of the collection. */
  const patchShareId = useCallback((id: string, shareId: string | null) => {
    commit(prev => {
      const next: Snapshot = {
        ...prev,
        prompts: prev.prompts.map(p => (p.id === id ? { ...p, shareId } : p)),
      };
      return next;
    });
  }, [commit]);

  const shareLink = useCallback(
    async (id: string) => {
      const res = await request(`/${id}/share`, { method: 'POST' });
      if (!res.ok) await readError(res, 'Failed to create the share link');
      const { shareId, url } = (await res.json()) as { shareId: string; url: string };
      patchShareId(id, shareId);
      return url;
    },
    [patchShareId, request]
  );

  const revokeShare = useCallback(
    async (id: string) => {
      const res = await request(`/${id}/share`, { method: 'DELETE' });
      if (!res.ok) await readError(res, 'Failed to withdraw the share link');
      patchShareId(id, null);
    },
    [patchShareId, request]
  );

  const updateAccess = useCallback(async (id: string, change: AccessChangeInput) => {
    const res = await request(`/${id}/access`, {
      method: 'PUT',
      body: JSON.stringify(change),
    });
    if (!res.ok) await readError(res, 'Failed to update who can access this prompt');
    const body = (await res.json()) as {
      access: PromptAccess | null;
      myRole: PromptRole | null;
      viaAdmin: boolean;
    };

    commit(prev => {
      const next: Snapshot = {
        ...prev,
        prompts:
          body.myRole === null
            ? prev.prompts.filter(p => p.id !== id)
            : prev.prompts.map(p =>
                p.id === id
                  ? { ...p, access: body.access, myRole: body.myRole!, viaAdmin: body.viaAdmin }
                  : p
              ),
      };
      return next;
    });
    if (body.myRole === null) versionCache.current.delete(id);
    return body.myRole;
  }, [commit, request]);

  /** Stars or unstars a prompt for this person only. Shown at once; put back if the save fails. */
  const setFavourite = useCallback(
    async (id: string, favourite: boolean) => {
      const apply = (on: boolean) =>
        commit(prev => {
          const rest = prev.favourites.filter(f => f !== id);
          return { ...prev, favourites: on ? [...rest, id] : rest };
        });
      apply(favourite);
      try {
        const res = await request(`/${id}/favourite`, {
          method: 'PUT',
          body: JSON.stringify({ favourite }),
        });
        if (!res.ok) await readError(res, 'Failed to save the favourite');
        // Again, in case a check answered from before the write landed in between.
        apply(favourite);
      } catch (err) {
        apply(!favourite);
        throw err;
      }
    },
    [commit, request]
  );

  const addLabels = useCallback(async (input: {
    categories?: string[];
    tags?: string[];
    models?: { id: string; name: string }[];
  }) => {
    const res = await request('/taxonomy', {
      method: 'POST',
      body: JSON.stringify({
        categories: input.categories ?? [],
        tags: input.tags ?? [],
        models: input.models ?? [],
      }),
    });
    if (!res.ok) await readError(res, 'Failed to save the label');
    const { taxonomy } = (await res.json()) as { taxonomy: PromptTaxonomy };

    commit(prev => {
      const next: Snapshot = { ...prev, taxonomy };
      return next;
    });
  }, [commit, request]);

  const removeLabel = useCallback(async (kind: 'category' | 'tag' | 'model', label: string) => {
    const res = await request(
      `/taxonomy?kind=${kind}&label=${encodeURIComponent(label)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) await readError(res, 'Failed to remove the label');
    const { taxonomy } = (await res.json()) as { taxonomy: PromptTaxonomy };

    commit(prev => {
      const next: Snapshot = { ...prev, taxonomy };
      return next;
    });
  }, [commit, request]);

  // The built-in five merged with whatever the team has added, newest first.
  // Derived here so every surface shares one ordering and one id → model map.
  const models = useMemo(() => mergeModels(snapshot.taxonomy.models), [snapshot.taxonomy.models]);
  const modelsById = useMemo(() => {
    const map: Record<string, PromptModel> = {};
    for (const m of models) map[m.id] = m;
    return map;
  }, [models]);

  const value = useMemo<PromptLibraryValue>(
    () => ({
      ...snapshot,
      lib,
      updateAccess,
      setFavourite,
      revalidate,
      loading,
      error,
      refresh,
      models,
      modelsById,
      getVersions,
      createPrompt,
      saveVersion,
      overwriteVersion,
      updateMeta,
      removePrompt,
      shareLink,
      revokeShare,
      addLabels,
      removeLabel,
    }),
    [
      snapshot,
      lib,
      updateAccess,
      setFavourite,
      revalidate,
      loading,
      error,
      refresh,
      models,
      modelsById,
      getVersions,
      createPrompt,
      saveVersion,
      overwriteVersion,
      updateMeta,
      removePrompt,
      shareLink,
      revokeShare,
      addLabels,
      removeLabel,
    ]
  );

  return <PromptLibraryContext.Provider value={value}>{children}</PromptLibraryContext.Provider>;
}

export function usePromptLibrary(): PromptLibraryValue {
  const ctx = useContext(PromptLibraryContext);
  if (!ctx) throw new Error('usePromptLibrary must be used inside PromptLibraryProvider');
  return ctx;
}
