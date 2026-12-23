'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { Alert, Button, Drawer, FieldError, Input, Label, Skeleton, TextArea, TextField, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { NO_DRAG } from '@/lib/drawerDrag';
import { goLoginOsLabel, isGoLoginProxyMode, type GoLoginProfile, type GoLoginProfileDetail } from '@/lib/gologin/types';
import { holderHas, type ManagedFolder, type ProfileHolder } from '../_lib/manage';
import FolderChecklist from './FolderChecklist';
import OsIcon from './OsIcon';
import ProxyFields, { EMPTY_PROXY, proxyComplete, proxyKey, proxyPayload, type ProxyDraft } from './ProxyFields';

interface Loaded {
  profile: GoLoginProfileDetail;
  folderIds: string[];
  /** Every user-facing folder — arrives with the profile, so no second request. */
  folders: ManagedFolder[];
}

/** The proxy as stored, in the form's shape. Unsupported modes are handled apart. */
function draftFrom(detail: GoLoginProfileDetail): ProxyDraft {
  const mode = detail.proxy.mode;
  return {
    enabled: isGoLoginProxyMode(mode),
    mode: isGoLoginProxyMode(mode) ? mode : 'http',
    host: detail.proxy.host,
    port: detail.proxy.port ? String(detail.proxy.port) : '',
    username: detail.proxy.username,
    password: '',
    keepPassword: detail.proxy.hasPassword,
  };
}

function sameProxy(a: ProxyDraft, b: ProxyDraft): boolean {
  if (a.enabled !== b.enabled) return false;
  return !a.enabled || proxyKey(a) === proxyKey(b);
}

function sameSet(a: ReadonlySet<string>, b: readonly string[]): boolean {
  return a.size === b.length && b.every((id) => a.has(id));
}

/**
 * Edit Profile — every fact about one profile, with the few that are safe to
 * change made editable.
 *
 * ## Two halves, and the line between them is GoLogin's, not ours
 *
 * **Editable:** name, notes, proxy, folders. GoLogin's own guidance lists these
 * as safe to change at any time.
 *
 * **Read-only:** the fingerprint — OS, user agent, screen, language, CPU,
 * memory, WebGL, WebRTC, canvas, timezone. GoLogin states these must never
 * change once an account has logged in ("websites treat the browser as a new
 * device"), so the panel shows them and says why they are fixed rather than
 * offering a control that would cost someone an account.
 *
 * ## Saving
 *
 * The Save bar exists only while something differs from what was loaded, and
 * only the changed fields are sent — each through its own field-scoped endpoint
 * server-side. A profile someone has open cannot be saved (the server refuses
 * too): a proxy change under a live session would not reach it, and the notes
 * write replays the whole document.
 *
 * Mount it keyed by profile id, only while open.
 */
export default function EditProfileSheet({ profileId, onClose, onSaved, canEditFolders, holder }: {
  profileId: string;
  onClose: () => void;
  onSaved: (profile: GoLoginProfile) => void;
  canEditFolders: boolean;
  /** Who has it open right now, if anyone, from the live lock snapshot. */
  holder: ProfileHolder | null;
}) {
  const authFetch = useAuthFetch();
  const { timezone } = useViewerTimezone();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [proxy, setProxy] = useState<ProxyDraft | null>(null);
  const [replacingProxy, setReplacingProxy] = useState(false);
  const [folderIds, setFolderIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRemoveProxy, setConfirmRemoveProxy] = useState(false);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  /** Put the form back to exactly what was loaded — Discard costs no request. */
  const applyLoaded = useCallback((data: Loaded) => {
    setName(data.profile.name);
    setNotes(data.profile.notes);
    setProxy(draftFrom(data.profile));
    setReplacingProxy(false);
    setFolderIds(new Set(data.folderIds));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data: Loaded = await authFetch(`/api/gologin/manage/profiles/${encodeURIComponent(profileId)}`);
      if (!aliveRef.current) return;
      setLoaded(data);
      applyLoaded(data);
    } catch (err) {
      if (aliveRef.current) setError(err instanceof Error ? err.message : 'Could not load the profile.');
    }
  }, [authFetch, applyLoaded, profileId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the last error is cleared as it starts
    void load();
  }, [load]);

  const detail = loaded?.profile ?? null;
  const baseline = useMemo(() => (detail ? draftFrom(detail) : null), [detail]);
  /** A proxy mode this form cannot express (SOCKS4, Tor, GoLogin's own…). */
  const foreignProxy =
    !!detail && detail.proxy.mode !== 'none' && !isGoLoginProxyMode(detail.proxy.mode) && !replacingProxy;

  const nameChanged = !!detail && name.trim() !== detail.name;
  const notesChanged = !!detail && notes.trim() !== detail.notes.trim();
  const proxyChanged = !!proxy && !!baseline && (replacingProxy || !sameProxy(proxy, baseline));
  const foldersChanged = !!loaded && !sameSet(folderIds, loaded.folderIds);
  const initialFolders = useMemo(() => new Set(loaded?.folderIds ?? []), [loaded]);
  const dirty = nameChanged || notesChanged || proxyChanged || foldersChanged;

  const removingProxy = proxyChanged && !proxy?.enabled && !!baseline?.enabled;

  const blocker = holder
    ? `${holderHas(holder)} this profile open.`
    : !name.trim()
      ? 'The profile needs a name.'
      : proxyChanged && proxy?.enabled && !proxyComplete(proxy)
        ? 'Enter the proxy’s IP and port.'
        : null;

  const save = () => {
    if (!detail || !dirty || blocker || saving) return;
    // Taking the proxy away puts a signed-in account on whichever desk opens it
    // next — asked, never a side effect of a segmented control.
    if (removingProxy) {
      setConfirmRemoveProxy(true);
      return;
    }
    void commit();
  };

  const commit = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      if (nameChanged) body.name = name.trim();
      if (notesChanged) body.notes = notes;
      if (proxyChanged && proxy) body.proxy = proxyPayload(proxy);
      if (foldersChanged) body.folderIds = [...folderIds];
      const result: { profile: GoLoginProfile } = await authFetch(
        `/api/gologin/manage/profiles/${encodeURIComponent(detail.id)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      );
      onSaved(result.profile);
      toast.success('Changes saved', { description: result.profile.name });
      onClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not save the profile.');
    } finally {
      if (aliveRef.current) setSaving(false);
    }
  };

  const formatDate = (ms: number | null) =>
    ms
      ? new Date(ms).toLocaleString('en-GB', {
          day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: timezone,
        })
      : '—';

  const fingerprint: [string, React.ReactNode][] = detail
    ? [
        [
          'Operating system',
          <span key="os" className="flex items-center gap-1.5">
            <OsIcon os={detail.os} osSpec={detail.osSpec} />
            {goLoginOsLabel(detail.os, detail.osSpec)}
          </span>,
        ],
        ['Browser', detail.browserType || '—'],
        ['User agent', detail.userAgent || '—'],
        ['Screen', detail.resolution || '—'],
        ['Language', detail.autoLang ? 'Follows the proxy’s location' : detail.language || '—'],
        ['Timezone', detail.timezoneFromIp ? 'Follows the proxy’s IP' : detail.timezone || '—'],
        ['Platform', detail.platform || '—'],
        ['CPU threads', detail.hardwareConcurrency ?? '—'],
        ['Memory', detail.deviceMemory ? `${detail.deviceMemory} GB` : '—'],
        ['WebGL', [detail.webglVendor, detail.webglRenderer].filter(Boolean).join(' · ') || '—'],
        ['WebRTC', detail.webRtcMode || '—'],
        ['Canvas', detail.canvasMode || '—'],
      ]
    : [];

  return (
    <>
      <Drawer>
        <Drawer.Backdrop
          isOpen
          onOpenChange={(open) => {
            if (open || saving) return;
            if (dirty) setConfirmDiscard(true);
            else onClose();
          }}
        >
          <Drawer.Content placement="right">
            <Drawer.Dialog {...NO_DRAG} className="w-full max-w-xl">
              <Drawer.CloseTrigger />
              <Drawer.Header className="pr-12">
                <div className="min-w-0">
                  <Drawer.Heading className="truncate">{detail?.name || 'Edit profile'}</Drawer.Heading>
                  <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">
                    {detail
                      ? `${detail.id} · created ${formatDate(detail.createdAtMs)}`
                      : error ? 'Not loaded' : 'Loading from GoLogin…'}
                  </p>
                </div>
              </Drawer.Header>

              <Drawer.Body className="flex flex-col gap-6">
                {error ? (
                  <LoadError message={error} onRetry={load} />
                ) : !detail || !proxy ? (
                  <div className="flex flex-col gap-5" role="status" aria-label="Loading profile">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex flex-col gap-2">
                        <Skeleton className="h-4 w-20 rounded-md" />
                        <Skeleton className="h-9 w-full rounded-xl" />
                      </div>
                    ))}
                    <Skeleton className="h-40 w-full rounded-2xl" />
                  </div>
                ) : (
                  <>
                    {holder && (
                      <Alert status="warning" className="bg-surface-secondary shadow-none">
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Title>{holderHas(holder)} this profile open</Alert.Title>
                          <Alert.Description>
                            {holder.self ? 'Close it to save changes.' : 'Changes can be saved once they close it.'}
                          </Alert.Description>
                        </Alert.Content>
                      </Alert>
                    )}

                    <TextField
                      fullWidth isRequired variant="secondary" validationBehavior="aria" maxLength={100}
                      value={name} onChange={setName} isInvalid={!name.trim()} isDisabled={saving}
                    >
                      <Label>Name</Label>
                      <Input />
                      <FieldError>The profile needs a name.</FieldError>
                    </TextField>
                    <TextField fullWidth variant="secondary" maxLength={2000} value={notes} onChange={setNotes} isDisabled={saving}>
                      <Label>Notes</Label>
                      <TextArea rows={3} className="resize-y" />
                    </TextField>

                    <section aria-labelledby="edit-connection" className="flex flex-col gap-3">
                      <h3 id="edit-connection" className="text-sm font-medium">Connection</h3>
                      {foreignProxy ? (
                        <>
                          <p className="[overflow-wrap:anywhere]">
                            <span className="uppercase">{detail.proxy.mode}</span>
                            {detail.proxy.host && ` · ${detail.proxy.host}`}
                          </p>
                          <p className="text-muted">
                            This proxy type is managed in GoLogin&rsquo;s own app. Replacing it here swaps it for an
                            HTTP or SOCKS5 proxy.
                          </p>
                          <Button
                            variant="secondary" size="sm" className="self-start"
                            onPress={() => {
                              setReplacingProxy(true);
                              setProxy(EMPTY_PROXY);
                            }}
                          >
                            Replace proxy
                          </Button>
                        </>
                      ) : (
                        <>
                          <ProxyFields draft={proxy} onChange={setProxy} isDisabled={saving} />
                          {/* A new proxy is safe; a new *location* is not. Said only when
                              an existing proxy is being replaced, so it is read. */}
                          {proxyChanged && proxy.enabled && baseline?.enabled && (
                            <Alert status="warning" role="status" className="bg-surface-secondary shadow-none">
                              <Alert.Indicator />
                              <Alert.Content>
                                <Alert.Description className="text-foreground">
                                  If an account is already signed in here, keep the new proxy in the same country
                                  and city. A sudden change of location can trigger a security check.
                                </Alert.Description>
                              </Alert.Content>
                            </Alert>
                          )}
                        </>
                      )}
                    </section>

                    <section aria-labelledby="edit-folders" className="flex flex-col gap-3">
                      <h3 id="edit-folders" className="text-sm font-medium">Folders</h3>
                      <FolderChecklist
                        folders={loaded?.folders ?? []}
                        loading={false}
                        error={null}
                        selected={folderIds}
                        initial={initialFolders}
                        disabled={!canEditFolders || saving}
                        maxHeightClass="max-h-44"
                        onChange={setFolderIds}
                      />
                      {!canEditFolders && <p className="text-xs text-muted">Changing folders needs the folder permission.</p>}
                    </section>

                    <section aria-labelledby="edit-fingerprint" className="flex flex-col gap-2">
                      <h3 id="edit-fingerprint" className="flex items-center gap-1.5 text-sm font-medium">
                        <Lock className="size-3.5 text-muted" aria-hidden />
                        Fingerprint, fixed at creation
                      </h3>
                      <p className="text-muted">
                        Changing these after an account has signed in makes sites see a new device, so they
                        can&rsquo;t be edited.
                      </p>
                      <dl className="divide-y divide-separator">
                        {fingerprint.map(([label, value]) => (
                          <div key={label} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 py-2.5">
                            <dt className="text-muted">{label}</dt>
                            <dd className="tabular-nums [overflow-wrap:anywhere]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="text-xs text-muted">
                        Updated {formatDate(detail.updatedAtMs)}
                        {detail.lastActivityMs ? ` · last active ${formatDate(detail.lastActivityMs)}` : ''}
                      </p>
                    </section>
                  </>
                )}
              </Drawer.Body>

              {/* Only while something differs from what was loaded: every write here
                  is a request against a token a rate limit destroys. */}
              {dirty && (
                <Drawer.Footer>
                  <p className="mr-auto min-w-0 text-sm text-muted" aria-live="polite">{blocker ?? 'Unsaved changes.'}</p>
                  <Button variant="tertiary" isDisabled={saving} onPress={() => loaded && applyLoaded(loaded)}>Discard</Button>
                  <Button isDisabled={!!blocker} isPending={saving} onPress={save}>Save changes</Button>
                </Drawer.Footer>
              )}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <ConfirmDialog
        open={confirmRemoveProxy}
        title={`Remove the proxy from ${detail?.name || 'this profile'}?`}
        body="Without a proxy it connects from the IP of whichever computer opens it next. An account signed in here will see a new location and may be locked or asked to verify."
        cancelLabel="Keep the proxy"
        confirmLabel="Remove proxy"
        onCancel={() => setConfirmRemoveProxy(false)}
        onConfirm={() => {
          setConfirmRemoveProxy(false);
          void commit();
        }}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        body={`The edits to ${detail?.name || 'this profile'} have not been saved to GoLogin.`}
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={onClose}
      />
    </>
  );
}
