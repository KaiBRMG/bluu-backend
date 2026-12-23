'use client';

import type { ReactNode } from 'react';
import { Mail, MessageCircle, Send } from 'lucide-react';
import { Drawer, Skeleton, buttonVariants } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { useOnboardingDetail } from '@/hooks/useCreatorOnboarding';
import {
  CHAPTERS, LIMIT_EXTRA_KEY, LIMIT_ITEMS, ageFrom, isVisible, limitKey, limitNoteKey, onboardingStage, screensFor,
  stripAt, telegramUrl, whatsappUrl,
} from '@/lib/creatorOnboarding';
import { NO_DRAG } from '@/lib/drawerDrag';
import type { OnboardingDetail } from '@/types/creatorOnboarding';
import { StageChip } from './onboardingUi';

/**
 * One applicant's onboarding, read back for the team in the order it is used:
 * contact, who they are, what they will and won't make, then the persona the
 * chat team works from. Every label comes from the question model, so this
 * cannot drift from what the creator was asked.
 */
export function AnswersDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { detail, error, retry } = useOnboardingDetail(id);
  return (
    <Drawer>
      <Drawer.Backdrop isOpen={id !== null} onOpenChange={open => { if (!open) onClose(); }}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-xl">
            <Drawer.CloseTrigger />
            {detail ? <Detail detail={detail} /> : (
              <>
                <Drawer.Header className="pr-12"><Drawer.Heading>Onboarding answers</Drawer.Heading></Drawer.Header>
                <Drawer.Body className="flex flex-col gap-4">
                  {error ? <LoadError message={error} onRetry={retry} /> : (
                    <>
                      <Skeleton className="h-9 w-64 rounded-xl" aria-label="Loading answers" />
                      <Skeleton className="h-64 w-full rounded-xl" />
                      <Skeleton className="h-40 w-full rounded-xl" />
                    </>
                  )}
                </Drawer.Body>
              </>
            )}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

function Detail({ detail: d }: { detail: OnboardingDetail }) {
  const a = d.answers;
  const handle = stripAt(a.telegram ?? d.telegram);
  const age = a.dob ? ageFrom(a.dob) : null;
  const questions = (chapter: 'you' | 'persona') =>
    screensFor(CHAPTERS.find(c => c.id === chapter)!, d.track).flatMap(s => s.questions).filter(q => isVisible(q, a));
  const limits = (answer: string | undefined) => LIMIT_ITEMS.filter(i => (a[limitKey(i.id)] || undefined) === answer);
  const yes = limits('Yes');
  const no = limits('No');
  const unanswered = limits(undefined).length;

  const about = [
    a.stageName && `“${a.stageName}”`,
    age !== null && String(age),
    [a.city || d.city, a.country || d.country].filter(Boolean).join(', '),
    d.track === 'of' ? 'Has OnlyFans' : 'New to OnlyFans',
  ].filter(Boolean).join(' · ');

  return (
    <>
      <Drawer.Header className="gap-3 pr-12">
        <div>
          <div className="flex items-center gap-2">
            <Drawer.Heading className="truncate">{d.name}</Drawer.Heading>
            <StageChip stage={onboardingStage(d.status, d.lastActivityAt ?? d.openedAt)} />
          </div>
          <p className="text-sm text-muted">{about}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {handle && (
            <a href={telegramUrl(handle)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: 'sm' })}>
              <Send className="size-4" aria-hidden /> Message @{handle}
            </a>
          )}
          {d.whatsapp && (
            <a href={whatsappUrl(d.whatsapp)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              <MessageCircle className="size-4" aria-hidden /> {d.whatsapp}
            </a>
          )}
          <a href={`mailto:${d.email}`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            <Mail className="size-4" aria-hidden /> {d.email}
          </a>
        </div>
        {d.status !== 'completed' && (
          <p className="text-xs tabular-nums text-muted">
            Still in progress: {d.requiredAnswered} of {d.requiredTotal} required answers. This is their draft.
          </p>
        )}
      </Drawer.Header>

      <Drawer.Body className="flex flex-col gap-8">
        <Section title="You">
          <dl className="divide-y divide-separator">
            {questions('you').map(q => (
              <div key={q.id} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] gap-4 py-2.5">
                <dt className="text-xs text-muted">{q.label}</dt>
                <dd className="whitespace-pre-wrap break-words text-sm">
                  {a[q.id] ? `${q.id === 'telegram' ? '@' : q.prefix ?? ''}${a[q.id]}` : <span className="text-muted">—</span>}
                  {q.id === 'dob' && age !== null && <span className="text-muted"> ({age})</span>}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="Limits" meta={`${yes.length} yes · ${no.length} no${unanswered ? ` · ${unanswered} unanswered` : ''}`}>
          <div className="grid gap-5 sm:grid-cols-2">
            <LimitColumn title="Will make" tone="text-success" items={yes} answers={a} />
            <LimitColumn title="Won’t make" tone="text-danger-soft-foreground" items={no} answers={a} />
          </div>
          {a[LIMIT_EXTRA_KEY] && (
            <div className="mt-4">
              <p className="text-xs text-muted">Anything else they’re happy to create</p>
              <p className="whitespace-pre-wrap text-sm">{a[LIMIT_EXTRA_KEY]}</p>
            </div>
          )}
        </Section>

        <Section title="Persona">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
            {questions('persona').filter(q => a[q.id]).map(q => (
              <div key={q.id} className={q.kind === 'textarea' ? 'col-span-2' : undefined}>
                <dt className="text-xs text-muted">{q.label}</dt>
                <dd className="whitespace-pre-wrap break-words text-sm">{a[q.id]}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </Drawer.Body>
    </>
  );
}

function Section({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium">{title}</h3>
        {meta && <span className="text-xs tabular-nums text-muted">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

function LimitColumn({ title, tone, items, answers }: {
  title: string;
  tone: string;
  items: typeof LIMIT_ITEMS;
  answers: Record<string, string>;
}) {
  return (
    <div>
      <h4 className={`mb-2 text-xs font-medium ${tone}`}>{title}</h4>
      {items.length === 0 ? <p className="text-sm text-muted">None</p> : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {items.map(i => (
            <li key={i.id}>
              {i.label}
              {i.detail && <span className="text-muted">, {i.detail}</span>}
              {answers[limitNoteKey(i.id)] && <span className="block text-xs text-muted">“{answers[limitNoteKey(i.id)]}”</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
