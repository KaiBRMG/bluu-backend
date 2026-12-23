import { Button, ErrorMessage } from '@heroui/react';
import {
  DATASETS,
  IMAGE_LABEL,
  MAX_OUTPUT_BYTES,
  MAX_WORKING_FILES,
  MAX_WORKING_FILE_BYTES,
  type TestDef,
} from '@/lib/training/modules';
import { cn } from '@/lib/utils';
import { minutesOf } from '../_lib/format';
import { fmtBytes } from '../_lib/upload';

/**
 * The briefing for an open test: the essentials (time, budget, deliverables, the
 * datasets by name), the rules, the screen check and Start. It carries no images
 * of any kind — nothing the briefing returns is signed. The full brief and the
 * source images appear only after Start.
 */
export function Briefing({
  test,
  error,
  screen,
  canStart,
  startHint,
  supported,
  onStart,
}: {
  test: TestDef;
  error: string;
  screen: React.ReactNode;
  canStart: boolean;
  /** Why Start is not yet available, or empty. */
  startHint: string;
  supported: boolean;
  onStart: () => void;
}) {
  const lead = test.brief.lead.find((b): b is string => typeof b === 'string');
  const finals = test.slots.length;
  return (
    <section aria-labelledby="briefing-heading" className="mt-12">
      <h2 id="briefing-heading" tabIndex={-1} className="scroll-mt-22 text-xl font-semibold outline-none">
        {test.id} · {test.title}
      </h2>
      <dl className="mt-4 grid max-w-prose grid-cols-2 gap-x-6 gap-y-3 text-base">
        <Fact label="Time" value={`${minutesOf(test.durationMs)} minutes`} />
        {test.budgetUsd !== undefined && <Fact label="Generation budget" value={`$${test.budgetUsd.toFixed(2)}`} />}
        <Fact label="Deliverables" value={test.deliverables} />
        {test.datasets.length > 0 && (
          <Fact
            label={test.datasets.length === 1 ? 'Dataset' : 'Datasets'}
            value={test.datasets.map((id) => DATASETS[id].label).join(', ')}
            // The brief's own dataset rule, only where the names alone do not say how they are used:
            // a choice per image (T4), or a dataset only where one applies (T5).
            note={datasetRuleMatters(test) ? test.datasetLine : undefined}
          />
        )}
      </dl>
      {lead && <p className="mt-4 max-w-prose text-base leading-relaxed">{lead}</p>}
      <p className="mt-2 text-sm text-muted">
        The full brief and the images appear when you start, so reading the brief is part of your time.
      </p>

      <h3 className="mt-8 text-base font-semibold">Before you start</h3>
      <ul className="mt-2 flex max-w-prose list-disc flex-col gap-1.5 pl-5 text-base leading-relaxed">
        <li>You have one attempt. The clock starts when you confirm and cannot be paused; refreshing or closing the page does not stop it.</li>
        {test.kind === 'sequence' ? (
          <li>
            Allow about {Math.round(test.sequence!.perImageMs / 1000)} seconds per image, then press Next. Answers save as you
            type, and you can go back to change one — but see every image first. When time runs out the page locks.
          </li>
        ) : (
          <>
            <li>When time runs out the page locks. An upload already on its way is kept; nothing started after zero is.</li>
            <li>
              Upload as you go. The {finals} final images must be {IMAGE_LABEL}, up to {fmtBytes(MAX_OUTPUT_BYTES)} each. Working
              files can be any type, up to {fmtBytes(MAX_WORKING_FILE_BYTES)} each, at most {MAX_WORKING_FILES}.
            </li>
          </>
        )}
        <li>
          Your entire screen is recorded until the test ends, and the team can watch it live. Close anything private and silence
          notifications first. If you stop sharing, the test locks until you share again — the clock keeps running.
        </li>
      </ul>

      <div className="mt-8 flex flex-col items-start gap-6">
        {error && <ErrorMessage role="alert" className="text-sm">{error}</ErrorMessage>}
        {screen}
        {/* A phone or tablet cannot share its screen, so it can read the briefing but never start. */}
        {supported && (
          <div className="flex flex-col items-start gap-3">
            {/* `aria-disabled`, not `isDisabled`: it stays focusable, so a keyboard or screen-reader user reaches it and hears why. */}
            <Button
              size="lg"
              aria-disabled={!canStart}
              aria-describedby={canStart ? undefined : 'start-hint'}
              onPress={() => { if (canStart) onStart(); }}
              className="px-8"
            >
              Start
            </Button>
            {/* Always mounted, so a change is announced. */}
            <p id="start-hint" role="status" className={cn('text-sm text-muted', canStart && 'sr-only')}>
              {canStart ? '' : startHint}
            </p>
          </div>
        )}
        <p className="text-sm text-muted">Stuck before you start? Contact whoever invited you.</p>
      </div>
    </section>
  );
}

/** Whether the test's dataset line says something its dataset names do not: identities are picked, or only some images have one. */
function datasetRuleMatters(test: TestDef): boolean {
  const assigned = test.slots.filter((s) => s.identity).length;
  return test.slots.some((s) => s.pickIdentity) || (assigned > 0 && assigned < test.slots.length);
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
      {note && <dd className="mt-0.5 text-sm text-muted">{note}</dd>}
    </div>
  );
}
