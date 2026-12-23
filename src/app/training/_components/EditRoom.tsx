'use client';

import { memo, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, BookOpen, Download, Images } from 'lucide-react';
import { Button, Card, Disclosure, Drawer, buttonVariants } from '@heroui/react';
import { ChoiceQuestion } from '@/components/public/FormFields';
import { NO_DRAG } from '@/lib/drawerDrag';
import {
  DATASETS,
  IMAGE_LABEL,
  IMAGE_TYPES,
  MAX_OUTPUT_BYTES,
  UPLOAD_GRACE_MS,
  WORKING_GRACE_MS,
  type BriefSection,
  type DatasetId,
  type SlotDef,
  type TestDef,
} from '@/lib/training/modules';
import type { SourceView, TestResponse } from '@/lib/training/types';
import { api, ApiError, isRetryable } from '../_lib/api';
import { fmtBytes, uploadFile } from '../_lib/upload';
import type { ScreenShare } from '../_lib/useScreenShare';
import { BriefView, ExplainerView } from './Brief';
import { DatasetModal } from './DatasetModal';
import { RoomFrame } from './RoomFrame';
import { EMPTY_SLOT, SlotUploader, type SlotState } from './SlotUploader';
import { TaskRecord } from './TaskRecord';
import { WorkingFiles } from './WorkingFiles';

interface EditRoomProps {
  initial: TestResponse;
  moduleId: string;
  test: TestDef;
  explainer: BriefSection[];
  now: () => number;
  /** `unsaved`: the task record never finished saving. */
  onEnded: (kind: 'time' | 'finished', filled: number, unsaved?: boolean) => void;
  /** The screen share the attempt is recorded from — owned by `ModuleView`, which runs the recorder. */
  share: ScreenShare;
  /** Segment uploads keep failing: the server will refuse uploads until they catch up. */
  recordingFailing: boolean;
}

/**
 * The focus room for T1–T6: after Start there is no navigation — only the
 * brief, the images, the slots, the working files, the task record and the clock.
 *
 * `edit` tests (T1–T5) show a row per source: the code, the source image, an
 * arrow, the slot it becomes. `generate` (T6) has no source to edit, so no
 * arrows: a grid of slots, with the supplied media in its own panel marked
 * viewing-only. Every rule here is enforced again on the server; the room just
 * says so before the candidate loses an upload.
 *
 * At zero the inputs lock, but anything already travelling is left to finish —
 * the server allows 30 s for a final image and 10 minutes for a working file —
 * and only then does the room hand over to "Time's up". A recorded attempt is
 * locked whenever the screen is not shared (`ScreenLock`); the clock keeps
 * running underneath.
 */
export function EditRoom({ initial, moduleId, test, explainer, now, onEnded, share, recordingFailing }: EditRoomProps) {
  const attempt = initial.attempt!;
  const sources = initial.sources ?? [];
  const base = `/api/training/modules/${moduleId}/tests/${test.id}`;

  const [slots, setSlots] = useState<Record<string, SlotState>>(() => {
    const out: Record<string, SlotState> = {};
    for (const def of test.slots) {
      const stored = attempt.slots.find((s) => s.slotId === def.id);
      out[def.id] = stored ? { ...EMPTY_SLOT, uploaded: true, previewUrl: stored.url, bytes: stored.bytes } : { ...EMPTY_SLOT };
    }
    return out;
  });
  const [choices, setChoices] = useState<Record<string, DatasetId>>(attempt.datasetChoices);
  const [identityError, setIdentityError] = useState<{ slotId: string; message: string } | null>(null);
  const identityCall = useRef(0);
  const [briefOpen, setBriefOpen] = useState(true);
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [datasets, setDatasets] = useState<{ open: boolean; at: DatasetId | null; n: number }>({ open: false, at: null, n: 0 });
  const [expired, setExpired] = useState(false);
  const [workBusy, setWorkBusy] = useState(0);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState('');
  // The task record is autosaved, so "nothing is travelling" has to include it: a note typed in the
  // last seconds is still on its way (or failing) when the clock reaches zero.
  const [recordPending, setRecordPending] = useState(false);
  const [recordGaveUp, setRecordGaveUp] = useState(false);
  const recordPendingRef = useRef(false);
  const onRecordPending = useCallback((pending: boolean) => {
    recordPendingRef.current = pending;
    setRecordPending(pending);
  }, []);

  // The file each slot last tried, so a failed upload can be sent again without finding it twice.
  const lastFile = useRef(new Map<string, File>());

  const filled = test.slots.filter((s) => slots[s.id].uploaded).length;
  const recordBusy = recordPending && !recordGaveUp;
  const busyCount = test.slots.filter((s) => slots[s.id].busy).length + workBusy + (recordBusy ? 1 : 0);
  const screenLocked = attempt.recording && !share.stream && !expired;
  const locked = expired || finishing || screenLocked;

  // A dialog does not wait out the lock: when the screen goes, the Finish prompt is dropped rather than held for the re-share.
  if (screenLocked && confirmFinish) setConfirmFinish(false);

  const patch = useCallback((id: string, next: Partial<SlotState>) => {
    setSlots((prev) => ({ ...prev, [id]: { ...prev[id], ...next } }));
  }, []);

  // Hand over once the clock is out AND nothing is still travelling. The cap covers the
  // server's grace — ten minutes when a working file is on its way — so a stuck upload
  // can never hold the room open.
  const handOver = useEffectEvent(() => onEnded('time', filled, recordPendingRef.current));
  useEffect(() => {
    if (!expired || busyCount > 0) return;
    const id = window.setTimeout(handOver, 500);
    return () => window.clearTimeout(id);
  }, [expired, busyCount]);
  useEffect(() => {
    if (!expired) return;
    const id = window.setTimeout(handOver, WORKING_GRACE_MS + 5_000);
    return () => window.clearTimeout(id);
  }, [expired]);
  // The server takes the task record only for the upload grace after the clock; past that, waiting on it is pointless.
  useEffect(() => {
    if (!expired) return;
    const id = window.setTimeout(() => setRecordGaveUp(true), UPLOAD_GRACE_MS);
    return () => window.clearTimeout(id);
  }, [expired]);

  async function upload(def: SlotDef, file: File) {
    if (locked) return;
    if (!(file.type in IMAGE_TYPES)) {
      // Name what was wrong with THIS file: an iPhone's HEIC, a PDF, a file with no type at all.
      const ext = file.name.includes('.') ? file.name.split('.').pop()!.toUpperCase().slice(0, 8) : '';
      patch(def.id, {
        error: `${ext ? `That is a ${ext} file. ` : 'That file type is not accepted. '}Upload a ${IMAGE_LABEL} image.`,
        retryable: false,
      });
      return;
    }
    if (file.size > MAX_OUTPUT_BYTES) {
      patch(def.id, { error: `That file is ${fmtBytes(file.size)}. The limit is ${fmtBytes(MAX_OUTPUT_BYTES)}.`, retryable: false });
      return;
    }
    lastFile.current.set(def.id, file);
    patch(def.id, { busy: true, progress: 0, error: '', retryable: false });
    let shown = 0;
    try {
      await uploadFile(base, { kind: 'final', slotId: def.id, contentType: file.type, size: file.size }, file, file.type, (p) => {
        // The XHR reports many times a second; the room only needs to move when the percentage does.
        const pct = Math.round(p * 100);
        if (pct !== shown) {
          shown = pct;
          patch(def.id, { progress: p });
        }
      });
      const previous = slots[def.id].previewUrl;
      if (previous?.startsWith('blob:')) URL.revokeObjectURL(previous);
      lastFile.current.delete(def.id);
      patch(def.id, { busy: false, uploaded: true, previewUrl: URL.createObjectURL(file), bytes: file.size, error: '' });
    } catch (err) {
      patch(def.id, {
        busy: false,
        error: err instanceof ApiError ? err.message : 'Something went wrong. Try again.',
        retryable: isRetryable(err),
      });
    }
  }

  // The rows are memoised, and a progress tick is a state change in this component: the handlers they
  // receive must keep their identity, so a percentage moving on one slot does not redraw the others.
  const uploadRef = useRef(upload);
  useEffect(() => {
    uploadRef.current = upload;
  });
  const handleFile = useCallback((def: SlotDef, file: File) => void uploadRef.current(def, file), []);
  const handleRetry = useCallback((def: SlotDef) => {
    const file = lastFile.current.get(def.id);
    if (file) void uploadRef.current(def, file);
  }, []);

  const chooseIdentity = useCallback(
    async (slotId: string, identity: DatasetId) => {
      setIdentityError(null);
      // Arrow keys can pick twice in a moment: only the latest answer is shown.
      const call = ++identityCall.current;
      try {
        const res = await api<{ choices: Record<string, DatasetId> }>(`${base}/identity`, {
          method: 'POST',
          body: { slotId, identity },
        });
        if (call === identityCall.current) setChoices(res.choices);
      } catch (err) {
        setIdentityError({ slotId, message: err instanceof ApiError ? err.message : 'Could not change that. Try again.' });
      }
    },
    [base],
  );

  async function finishEarly() {
    setFinishing(true);
    setFinishError('');
    try {
      // Finishing locks the task record, which pushes its last edit; give that a moment to land before the room goes.
      for (let waited = 0; recordPendingRef.current && waited < 8_000; waited += 200) await new Promise((r) => window.setTimeout(r, 200));
      await api(`${base}/finish`, { method: 'POST' });
      onEnded('finished', filled, recordPendingRef.current);
    } catch (err) {
      setFinishing(false);
      setConfirmFinish(false);
      setFinishError(err instanceof ApiError ? err.message : 'Could not finish. Try again.');
    }
  }

  const openDatasets = useCallback((at: DatasetId | null) => setDatasets((d) => ({ open: true, at, n: d.n + 1 })), []);
  const sourceFor = (slotId: string) => sources.find((s) => s.slotId === slotId);

  const tools = (className?: string) => (
    <>
      {test.datasets.length > 0 && (
        <Button variant="secondary" className={className} onPress={() => openDatasets(null)}>
          <Images aria-hidden />
          Datasets
        </Button>
      )}
      <Button variant="secondary" className={className} onPress={() => setExplainerOpen(true)}>
        <BookOpen aria-hidden />
        Explainer
      </Button>
    </>
  );

  return (
    <>
      <RoomFrame
        test={test}
        attempt={attempt}
        now={now}
        share={share}
        screenLocked={screenLocked}
        expired={expired}
        onExpire={() => setExpired(true)}
        recordingWarning={
          recordingFailing
            ? 'Your screen recording is not reaching us, so uploads wait until it catches up. Check your connection.'
            : null
        }
        progress={{
          value: filled,
          total: test.slots.length,
          text: `${filled} of ${test.slots.length} uploaded`,
          label: 'Final images uploaded',
        }}
        tools={tools('w-full')}
        finish={{
          label: 'Finish early',
          body: `You have uploaded ${filled} of ${test.slots.length} final images. Once you finish you cannot change anything.`,
          cancelLabel: 'Keep working',
          isOpen: confirmFinish,
          onOpenChange: setConfirmFinish,
          pending: finishing,
          error: finishError,
          onConfirm: () => void finishEarly(),
        }}
      >
        {/* Below `lg` the rail is a pinned band with no room for these. */}
        <div className="mt-4 flex flex-wrap gap-2 lg:hidden">{tools()}</div>

        {/* The brief reads first and folds once read. */}
        <Card className="mt-6 gap-0 p-0">
          <Disclosure isExpanded={briefOpen} onExpandedChange={setBriefOpen}>
            <Disclosure.Heading level={2}>
              <Disclosure.Trigger id="brief-trigger" className="flex min-h-14 w-full items-center justify-between gap-3 rounded-3xl px-5 text-left text-base font-semibold">
                Brief
                <Disclosure.Indicator />
              </Disclosure.Trigger>
            </Disclosure.Heading>
            <Disclosure.Content>
              <Disclosure.Body className="px-3 pt-0 pb-3">
                <BriefView test={test} compact />
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-4 -ml-2"
                  onPress={() => {
                    setBriefOpen(false);
                    // This button folds away with the brief: leave focus on the one that opens it again.
                    document.getElementById('brief-trigger')?.focus();
                  }}
                >
                  Hide the brief
                </Button>
              </Disclosure.Body>
            </Disclosure.Content>
          </Disclosure>
        </Card>

        {expired && (
          <Card role="status" className="mt-6 px-5 text-sm">
            {busyCount > 0 ? "Time's up. Saving what is still arriving…" : "Time's up."}
          </Card>
        )}

        <section aria-labelledby="finals-heading" className="mt-10">
          <h2 id="finals-heading" className="text-lg font-semibold">Final images</h2>
          <p className="mt-1 text-sm text-muted">Every upload is saved the moment it finishes.</p>

          {test.kind === 'edit' ? (
            <ol className="mt-4 flex flex-col gap-4">
              {test.slots.map((def) => (
                <EditRow
                  key={def.id}
                  def={def}
                  source={sourceFor(def.id)}
                  state={slots[def.id]}
                  choice={choices[def.id]}
                  choices={choices}
                  choiceError={identityError?.slotId === def.id ? identityError.message : undefined}
                  identities={test.datasets}
                  locked={locked}
                  onFile={handleFile}
                  onRetry={handleRetry}
                  onDataset={openDatasets}
                  onChoose={chooseIdentity}
                />
              ))}
            </ol>
          ) : (
            <GenerateGrid test={test} slots={slots} locked={locked} onFile={handleFile} onRetry={handleRetry} />
          )}
        </section>

        {test.kind === 'generate' && <Inspiration sources={sources} />}

        <WorkingFiles base={base} initial={attempt.workingFiles} locked={locked} expired={expired} onBusy={setWorkBusy} />
        <TaskRecord base={base} initial={attempt.text} locked={expired || finishing} onPending={onRecordPending} />
      </RoomFrame>

      {test.datasets.length > 0 && (
        <DatasetModal
          key={datasets.n}
          open={datasets.open && !screenLocked}
          onOpenChange={(open) => setDatasets((d) => ({ ...d, open }))}
          base={base}
          identities={test.datasets}
          initial={datasets.at}
        />
      )}
      <Drawer.Backdrop isOpen={explainerOpen && !screenLocked} onOpenChange={setExplainerOpen}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="sm:w-[36rem]">
            <Drawer.CloseTrigger />
            <Drawer.Header className="pr-12">
              <Drawer.Heading>Explainer</Drawer.Heading>
              <p className="text-sm text-muted">The rules that apply to every test.</p>
            </Drawer.Header>
            <Drawer.Body>
              <ExplainerView sections={explainer} />
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </>
  );
}

// ─── Rows ────────────────────────────────────────────────────────────────────

interface EditRowProps {
  def: SlotDef;
  source: SourceView | undefined;
  state: SlotState;
  choice: DatasetId | undefined;
  choices: Record<string, DatasetId>;
  choiceError: string | undefined;
  identities: DatasetId[];
  locked: boolean;
  onFile: (def: SlotDef, file: File) => void;
  onRetry: (def: SlotDef) => void;
  onDataset: (at: DatasetId | null) => void;
  onChoose: (slotId: string, identity: DatasetId) => void;
}

/** One source → one final: the code, the source image, an arrow, the slot. Memoised: only the row whose slot moved redraws. */
const EditRow = memo(function EditRow({ def, source, state, choice, choices, choiceError, identities, locked, onFile, onRetry, onDataset, onChoose }: EditRowProps) {
  return (
    <li>
      <Card className="gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="text-base font-semibold tabular-nums">{def.code}</h3>
          {def.identity && (
            <Button
              variant="secondary"
              size="sm"
              onPress={() => onDataset(def.identity!)}
              aria-label={`Open the ${DATASETS[def.identity].label} dataset`}
            >
              <Images aria-hidden />
              {DATASETS[def.identity].label} dataset
            </Button>
          )}
        </div>

        {def.correction && (
          <div className="flex max-w-prose flex-col gap-1 text-sm leading-relaxed">
            <p className="font-medium">{def.correction.title}</p>
            {def.correction.body.map((p) => <p key={p}>{p}</p>)}
          </div>
        )}

        {/* T4: each identity is used exactly once, so choosing one already on another slot SWAPS the
            two — and says which slot has it. A slot with an upload is locked: its identity is part of
            what was submitted. */}
        {def.pickIdentity && (
          <ChoiceQuestion
            label="Identity for this image"
            value={choice ?? ''}
            error={choiceError}
            isDisabled={locked || state.uploaded || state.busy}
            onChange={(id) => onChoose(def.id, id as DatasetId)}
            options={identities.map((id) => {
              const usedOn = id !== choice && Object.entries(choices).find(([s, v]) => v === id && s !== def.id)?.[0];
              return { value: id, label: usedOn ? `${DATASETS[id].label} (used on ${usedOn})` : DATASETS[id].label };
            })}
          />
        )}

        <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <figure className="min-w-0">
            {source ? (
              <div className="relative overflow-hidden rounded-xl border border-border bg-background">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={source.thumbUrl}
                  alt={`Source image ${def.code}`}
                  width={source.width}
                  height={source.height}
                  decoding="async"
                  className="mx-auto max-h-96 w-auto max-w-full object-contain"
                />
                <a
                  href={source.downloadUrl}
                  data-download
                  aria-label={`Download the original of source ${def.code}`}
                  className={`${buttonVariants({ variant: 'secondary', isIconOnly: true })} absolute top-2 right-2`}
                >
                  <Download aria-hidden />
                </a>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted">Source image unavailable.</p>
            )}
            <figcaption className="mt-1.5 text-xs text-muted">Source · {source?.name ?? def.code}</figcaption>
          </figure>
          <ArrowRight className="mx-auto hidden size-5 text-muted md:block" aria-hidden />
          <ArrowDown className="mx-auto size-5 text-muted md:hidden" aria-hidden />
          <SlotUploader
            stem={def.stem}
            state={state}
            disabled={locked}
            waitingFor={def.pickIdentity && !choice ? 'Choose which identity this image uses first.' : undefined}
            onFile={(file) => onFile(def, file)}
            onRetry={() => onRetry(def)}
          />
        </div>
      </Card>
    </li>
  );
});

/** T6: no source to edit, so no arrows — identities across, the three tiers down. */
function GenerateGrid({
  test,
  slots,
  locked,
  onFile,
  onRetry,
}: {
  test: TestDef;
  slots: Record<string, SlotState>;
  locked: boolean;
  onFile: (def: SlotDef, file: File) => void;
  onRetry: (def: SlotDef) => void;
}) {
  const identities = [...new Set(test.slots.map((s) => s.identity!))];
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {identities.map((id) => (
        <Card key={id} role="group" aria-labelledby={`gen-${id}`} className="gap-4 p-4 sm:p-5">
          <h3 id={`gen-${id}`} className="text-base font-semibold">{DATASETS[id].label}</h3>
          {test.slots
            .filter((s) => s.identity === id)
            .map((def) => (
              <SlotUploader key={def.id} compact stem={def.stem} state={slots[def.id]} disabled={locked} onFile={(f) => onFile(def, f)} onRetry={() => onRetry(def)} />
            ))}
        </Card>
      ))}
    </div>
  );
}

/** T6: the supplied media. Viewing only — there is deliberately no download. */
function Inspiration({ sources }: { sources: SourceView[] }) {
  const groups = [...new Set(sources.map((s) => s.group ?? ''))];
  return (
    <section aria-labelledby="inspiration-heading" className="mt-12">
      <h2 id="inspiration-heading" className="text-lg font-semibold">Inspiration — viewing only</h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        Do not edit these or use them as input, and do not recreate their compositions.
      </p>
      {groups.map((g) => (
        <div key={g} className="mt-4">
          {g && <h3 className="text-sm font-semibold">{g}</h3>}
          <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
            {sources
              .filter((s) => (s.group ?? '') === g)
              .map((s, n) => (
                <li key={s.id} className="overflow-hidden rounded-lg border border-border bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={s.thumbUrl}
                    alt={`${g ? `${g}, ` : ''}inspiration image ${n + 1}, viewing only`}
                    loading="lazy"
                    decoding="async"
                    className="aspect-3/4 w-full object-cover"
                  />
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
